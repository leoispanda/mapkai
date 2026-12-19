import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from '../../scripts/fixtures/d1-sqlite.mjs';
import {
  billingCycleStart, COST_GUARD_KEY, COST_GUARD_LIMITS, COST_GUARD_SCHEMA_SQL, R2_OUTCOMES_SCHEMA_SQL,
  COST_GUARD_RESERVATION_SQL, wrapR2Bucket,
} from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { BUCKETS } from './inventory.mjs';
import { SCHEMA, bootstrap, commitStatements } from './ledger.mjs';
import worker, { reconcile } from './worker.mjs';

const hour = 3600_000;
const start = Date.UTC(2026, 11, 18, 1, 41);
const MiB = 1024 ** 2;
const decline = 512 * 1024;
const first = start + 6 * hour;
const second = start + 12 * hour;

function fixture(t, { baseline = true, classA = 100 } = {}) {
  const db = sqliteBinding();
  const sql = db.sqlite;
  const prepare = db.prepare;
  db.prepare = query => query === COST_GUARD_RESERVATION_SQL
    ? { bind: (...args) => prepare(query).bind(Object.fromEntries(args.map((v, i) => ['?' + (i + 1), v]))) }
    : prepare(query);
  t.after(() => sql.close());
  sql.exec(COST_GUARD_SCHEMA_SQL);
  sql.exec(R2_OUTCOMES_SCHEMA_SQL);
  sql.exec(SCHEMA);
  sql.prepare('INSERT INTO cloudflare_cost_guard VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(COST_GUARD_KEY, billingCycleStart(start), classA, 1000, 256 * MiB, 7 * 1024 * MiB, start - hour);

  const guard = () => ({ ...sql.prepare('SELECT * FROM cloudflare_cost_guard').get() });
  const snapshots = () => sql.prepare('SELECT * FROM r2_reconciliation ORDER BY seq').all();
  const env = { CLOUDFLARE_COST_DB: db };
  const inventory = {};
  const calls = [];
  for (const [i, key] of Object.keys(BUCKETS).entries()) {
    const count = [25, 600, 0, 20, 75, 50][i];
    inventory[key] = { count, bytes: count * 6 * MiB };
    env[key] = { async list() {
      calls.push(key);
      const { count, bytes } = inventory[key];
      const size = count ? Math.floor(bytes / count) : 0;
      const objects = Array(count).fill({ size, storageClass: 'Standard' });
      if (count) objects[0] = { size: size + bytes % count, storageClass: 'Standard' };
      return { objects, truncated: false, delimitedPrefixes: [] };
    } };
  }
  if (baseline) {
    const row = bootstrap({ inventory, ledger: guard(), nowMs: start, releasedBytes: 0 });
    for (const { sql: statement, params } of commitStatements(row)) sql.prepare(statement).run(...params);
  }
  inventory.MAPKAI_REVIEW_MEDIA.bytes -= decline;
  inventory.MAPKAI_REVIEW_MEDIA.count--;
  return { db, sql, env, guard, snapshots, calls, inventory };
}

// Failed runs may throw or signal that the reconciliation was skipped. The
// accounting and any outstanding candidate are the durable contract.
async function blocked(env, at = second) {
  try { await reconcile(env, at); } catch {}
}

test('the Worker exposes only a scheduled handler', () => {
  assert.deepEqual(Object.keys(worker), ['scheduled']);
  assert.equal(typeof worker.scheduled, 'function');
});

for (const [label, change, credit] of [
  ['new object', 2048, 0],
  ['equal size overwrite', 0, 2048],
  ['larger replacement', 512, 1536],
  ['smaller replacement', -512, 2560],
  ['deletion together with a PUT', -4096, 6144],
  ['failed condition', 0, 2048],
]) {
  test(label + ' consumes the proof exactly once, leaving ambiguous writes charged', async t => {
    const { env, guard, inventory, snapshots } = fixture(t);
    inventory.MAPKAI_REVIEW_MEDIA.bytes += decline + change;
    inventory.MAPKAI_REVIEW_MEDIA.count++;
    const original = guard();
    const bucket = wrapR2Bucket({ async put(key) {
      if (key === 'timeout') throw new Error('unknown');
      return label === 'failed condition' ? null : { size: 2048 };
    } }, env, { now: () => start + 1 });
    await bucket.put('object', new Uint8Array(2048), { onlyIf: { etagDoesNotMatch: '*' } });
    await assert.rejects(bucket.put('timeout', new Uint8Array(123)));
    const before = guard();
    assert.equal(before.storage_bytes_reserved, original.storage_bytes_reserved + 2171);
    assert.equal((await reconcile(env, first)).releasedBytes, 0);
    assert.equal((await reconcile(env, second)).releasedBytes, credit);
    assert.equal(snapshots().at(-1).confirmed_bytes, 2048);
    assert.equal((await reconcile(env, second + 6 * hour)).releasedBytes, 0);
    assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved - credit);
    assert.equal(guard().upload_bytes_used, before.upload_bytes_used);
    assert.equal(guard().class_a_used, before.class_a_used + 18);
  });
}

test('a late receipt during confirmation requires another matching full scan', async t => {
  const { env, guard, inventory, sql } = fixture(t);
  inventory.MAPKAI_REVIEW_MEDIA.bytes += decline;
  const before = guard();
  sql.exec('UPDATE cloudflare_cost_guard SET upload_bytes_used=upload_bytes_used+25, storage_bytes_reserved=storage_bytes_reserved+25');
  await reconcile(env, first);
  sql.prepare("INSERT INTO r2_put_outcomes VALUES (?, ?, 25, 'stored')")
    .run(before.cycle_start, before.upload_bytes_used + 25);
  assert.equal((await reconcile(env, second)).releasedBytes, 0);
  assert.equal((await reconcile(env, second + 6 * hour)).releasedBytes, 25);
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved);
});

test('a late successful overwrite releases only its own provisional hold', async t => {
  const { env, guard, inventory, sql } = fixture(t);
  inventory.MAPKAI_REVIEW_MEDIA.bytes += decline + 10;
  const before = guard();
  sql.exec('UPDATE cloudflare_cost_guard SET upload_bytes_used=upload_bytes_used+25, storage_bytes_reserved=storage_bytes_reserved+25');
  assert.equal((await reconcile(env, first)).addedBytes, 10);
  sql.prepare("INSERT INTO r2_put_outcomes VALUES (?, ?, 25, 'stored')")
    .run(before.cycle_start, before.upload_bytes_used + 25);
  assert.equal((await reconcile(env, second)).releasedBytes, 0);
  assert.equal((await reconcile(env, second + 6 * hour)).releasedBytes, 25);
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved + 10);
});

test('overlapping receipt intervals cannot produce credit', async t => {
  const { env, guard, sql, snapshots } = fixture(t);
  const before = guard();
  sql.exec('UPDATE cloudflare_cost_guard SET upload_bytes_used=upload_bytes_used+50, storage_bytes_reserved=storage_bytes_reserved+50');
  for (const n of [20, 25]) sql.prepare("INSERT INTO r2_put_outcomes VALUES (?, ?, 20, 'stored')")
    .run(before.cycle_start, before.upload_bytes_used + n);
  await assert.rejects(reconcile(env, first));
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved + 50);
  assert.equal(snapshots().length, 1);
});

test('two independent stable scans release a net decline once, preserving all usage counters', async t => {
  const { env, guard, calls } = fixture(t);
  const initial = guard();
  await reconcile(env, first);
  assert.equal(guard().storage_bytes_reserved, initial.storage_bytes_reserved);
  assert.equal(calls.length, 6);
  await reconcile(env, second);
  assert.equal(guard().storage_bytes_reserved, initial.storage_bytes_reserved - decline);
  await reconcile(env, second + 6 * hour);
  const after = guard();
  assert.equal(calls.length, 18);
  assert.equal(after.class_a_used, initial.class_a_used + calls.length);
  assert.equal(after.storage_bytes_reserved, initial.storage_bytes_reserved - decline);
  assert.equal(after.class_b_used, initial.class_b_used);
  assert.equal(after.upload_bytes_used, initial.upload_bytes_used);
  assert.equal(after.cycle_start, initial.cycle_start);
});

test('an immediate retry or a recovered inventory cannot release the pending decrease', async t => {
  const { env, inventory, guard } = fixture(t);
  const reserved = guard().storage_bytes_reserved;
  await reconcile(env, first);
  await blocked(env, first + hour - 1);
  assert.equal(guard().storage_bytes_reserved, reserved);
  inventory.MAPKAI_REVIEW_MEDIA.bytes += decline;
  inventory.MAPKAI_REVIEW_MEDIA.count++;
  await reconcile(env, second);
  assert.equal(guard().storage_bytes_reserved, reserved);
});

test('missing baseline or insufficient Class A headroom stops before the first LIST', async t => {
  for (const settings of [{ baseline: false }, { classA: COST_GUARD_LIMITS.classA - 1015 }]) {
    const { env, guard, calls, snapshots } = fixture(t, settings);
    const before = [guard(), snapshots()];
    await blocked(env, first);
    assert.deepEqual([guard(), snapshots()], before);
    assert.deepEqual(calls, []);
  }
});

test('a failed last bucket keeps all LIST charges but cannot commit the pending release', async t => {
  const { env, guard, snapshots } = fixture(t);
  await reconcile(env, first);
  const before = guard();
  const history = snapshots();
  let attempted = false;
  env.TURNPO_PROFILE_MEDIA.list = async () => { attempted = true; throw new Error('incomplete scan'); };
  await blocked(env);
  assert.ok(attempted);
  assert.equal(guard().class_a_used, before.class_a_used + 6);
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved);
  assert.deepEqual(snapshots(), history);
});

test('uploads and cycle changes during the scan cannot be overwritten by reconciliation', async t => {
  for (const change of [
    'storage_bytes_reserved = storage_bytes_reserved + 123, upload_bytes_used = upload_bytes_used + 123',
    'upload_bytes_used = upload_bytes_used + 123',
    "cycle_start = '2027-01-07'",
  ]) {
    const { env, sql, snapshots, guard } = fixture(t);
    await reconcile(env, first);
    const history = snapshots();
    const last = env.TURNPO_PROFILE_MEDIA.list;
    let concurrent;
    env.TURNPO_PROFILE_MEDIA.list = async () => {
      sql.exec('UPDATE cloudflare_cost_guard SET ' + change);
      concurrent = guard();
      return last();
    };
    await blocked(env);
    assert.ok(concurrent);
    assert.deepEqual(guard(), concurrent);
    assert.deepEqual(snapshots(), history);
  }
});

test('a billing cycle change after the first page stops before making a second LIST', async t => {
  const { env, guard, calls, sql, snapshots } = fixture(t);
  await reconcile(env, first);
  const history = snapshots();
  const before = guard();
  calls.length = 0;
  const list = env.MAPKAI_FINANCE_MEDIA.list;
  env.MAPKAI_FINANCE_MEDIA.list = async () => {
    sql.exec("UPDATE cloudflare_cost_guard SET cycle_start = '2027-01-07'");
    return list();
  };
  await blocked(env);
  assert.deepEqual(calls, ['MAPKAI_FINANCE_MEDIA']);
  assert.equal(guard().cycle_start, '2027-01-07');
  assert.equal(guard().class_a_used, before.class_a_used + 1);
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved);
  assert.deepEqual(snapshots(), history);
});

test('overlapping schedules commit at most one release for the same observation', async t => {
  const { env, guard, calls, snapshots } = fixture(t);
  const initial = guard();
  await reconcile(env, first);
  await Promise.all([reconcile(env, second), reconcile(env, second)]);
  assert.equal(snapshots().length, 3);
  assert.equal(guard().storage_bytes_reserved, initial.storage_bytes_reserved - decline);
  assert.equal(guard().class_a_used, initial.class_a_used + calls.length);
});

test('a final transaction failure rolls back the release and its checkpoint together', async t => {
  const { db, env, guard, snapshots } = fixture(t);
  await reconcile(env, first);
  const pending = snapshots();
  const before = guard();
  const batch = db.batch;
  let attempted = false;
  db.batch = statements => {
    attempted = true;
    return batch([...statements, db.prepare('SELECT * FROM missing_fixture_table')]);
  };
  await blocked(env);
  assert.ok(attempted);
  assert.equal(guard().class_a_used, before.class_a_used + 6);
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved);
  assert.deepEqual(snapshots(), pending);
  db.batch = batch;
  await reconcile(env, second + hour);
  assert.equal(guard().storage_bytes_reserved, before.storage_bytes_reserved - decline);
});
