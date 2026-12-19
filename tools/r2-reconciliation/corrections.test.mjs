import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from '../../scripts/fixtures/d1-sqlite.mjs';
import {
  billingCycleStart, COST_GUARD_KEY, COST_GUARD_LIMITS, COST_GUARD_RESERVATION_SQL,
  COST_GUARD_SCHEMA_SQL, R2_OUTCOMES_SCHEMA_SQL, reserveR2Usage, wrapR2Bucket,
} from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { BUCKETS } from './inventory.mjs';
import { SCHEMA, bootstrap, commitStatements } from './ledger.mjs';
import { reconcile } from './worker.mjs';
import { createReleaseLedger } from './release-ledger.mjs';

const MiB = 1024 ** 2;
const GiB = 1024 * MiB;
const cap = COST_GUARD_LIMITS.storageBytes;
const buffer = 128 * MiB;
const initial = 5 * GiB + buffer;
const start = Date.UTC(2026, 11, 18, 1, 41);
const at = n => start + n * 6 * 3600_000;

function fixture(t) {
  const db = sqliteBinding();
  const sql = db.sqlite;
  t.after(() => sql.close());
  sql.exec(COST_GUARD_SCHEMA_SQL);
  sql.exec(R2_OUTCOMES_SCHEMA_SQL);
  sql.exec(SCHEMA);
  sql.prepare('INSERT INTO cloudflare_cost_guard VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(COST_GUARD_KEY, billingCycleStart(start), 100, 1000, 256 * MiB, initial, start);

  // node:sqlite binds the guard's numbered D1 parameters by name.
  const prepare = db.prepare;
  db.prepare = statement => statement === COST_GUARD_RESERVATION_SQL ? {
    bind: (...params) => prepare(statement).bind(Object.fromEntries(params.map((v, i) => ['?' + (i + 1), v]))),
  } : prepare(statement);

  const guard = () => ({ ...sql.prepare('SELECT * FROM cloudflare_cost_guard').get() });
  const latest = () => sql.prepare('SELECT * FROM r2_reconciliation ORDER BY seq DESC LIMIT 1').get();
  const env = { CLOUDFLARE_COST_DB: db };
  const inventory = {};
  for (const key of Object.keys(BUCKETS)) {
    inventory[key] = key === 'MAPKAI_PREVIEW_MEDIA' ? { count: 0, bytes: 0 } : { count: 2, bytes: GiB };
    env[key] = { async list() {
      const { count, bytes } = inventory[key];
      const objects = Array.from({ length: count }, (_, i) => ({
        size: Math.floor(bytes / count) + (i < bytes % count ? 1 : 0), storageClass: 'Standard',
      }));
      return { objects, truncated: false };
    } };
  }
  const row = bootstrap({ inventory, ledger: guard(), nowMs: start, releasedBytes: 0 });
  for (const { sql: statement, params } of commitStatements(row)) sql.prepare(statement).run(...params);
  return { env, guard, latest, inventory, scan: n => reconcile(env, at(n)) };
}

test('batch receipts reconcile overwrites and conflicts exactly once while an uncertain PUT stays reserved', async t => {
  const { env, guard, inventory, scan } = fixture(t);
  const db = createReleaseLedger(async (sql, params) => [
    await env.CLOUDFLARE_COST_DB.prepare(sql).bind(...params).all(),
  ]);
  const before = guard();
  const batch = wrapR2Bucket({
    async put(key, bytes) {
      if (key === 'unknown') throw new Error('transfer interrupted');
      return key === 'conflict' ? null : { size: bytes.byteLength };
    },
  }, { CLOUDFLARE_COST_DB: db }, { now: () => start + 1 });
  await batch.put('catalog', new Uint8Array(100));
  inventory.MAPKAI_REVIEW_MEDIA.bytes += 10;
  await batch.put('conflict', new Uint8Array(40), { onlyIf: { etagDoesNotMatch: '*' } });
  await assert.rejects(batch.put('unknown', new Uint8Array(25)), /interrupted/);
  assert.equal(guard().storage_bytes_reserved, initial + 165);
  assert.equal((await scan(1)).releasedBytes, 0);
  assert.equal((await scan(2)).releasedBytes, 130);
  assert.equal((await scan(3)).releasedBytes, 0);
  assert.equal(guard().storage_bytes_reserved, initial + 10 + 25);
  assert.equal(guard().upload_bytes_used, before.upload_bytes_used + 165);
  assert.equal(guard().class_a_used, before.class_a_used + 3 + 3 * 6);
});

test('one complete scan restores the full buffer even when objects alone fit the reservation', async t => {
  const { guard, latest, inventory, scan } = fixture(t);
  const before = guard();
  inventory.MAPKAI_REVIEW_MEDIA.bytes += buffer / 2;
  const correction = await scan(1);
  assert.equal(correction.addedBytes, buffer / 2);
  assert.equal(correction.releasedBytes, 0);
  assert.equal(correction.uncoveredBytes, 0);
  assert.deepEqual(guard(), {
    ...before, class_a_used: before.class_a_used + 6, updated_at: at(1), storage_bytes_reserved: initial + buffer / 2,
  });
  assert.equal(latest().before_bytes, initial);
  assert.equal(latest().after_bytes, initial + buffer / 2);
  assert.equal(latest().buffer_bytes, buffer);
  await scan(2);
  assert.equal(guard().storage_bytes_reserved, initial + buffer / 2);
});

test('a partial scan cannot increase the reservation even when a large bucket was already listed', async t => {
  const { env, guard, inventory, latest, scan } = fixture(t);
  const before = guard();
  const original = latest();
  inventory.MAPKAI_FINANCE_MEDIA.bytes = cap;
  env.TURNPO_PROFILE_MEDIA.list = async () => { throw new Error('incomplete scan'); };
  await assert.rejects(scan(1), /Incomplete R2 inventory/);
  assert.equal(guard().class_a_used, before.class_a_used + 6);
  assert.equal(guard().storage_bytes_reserved, initial);
  assert.deepEqual(latest(), original);
});

for (const [level, total] of [['just below', cap - buffer / 2], ['above', cap + 1]]) {
  test('inventory ' + level + ' the cap leaves reads available and blocks positive PUTs', async t => {
    const { env, guard, inventory, latest, scan } = fixture(t);
    inventory.TURNPO_MEDIA.bytes = total - 4 * GiB;
    const correction = await scan(1);
    assert.equal(correction.addedBytes, cap - initial);
    assert.equal(correction.releasedBytes, 0);
    assert.equal(correction.uncoveredBytes, total + buffer - cap);
    const before = guard();
    assert.equal(before.storage_bytes_reserved, cap);
    assert.deepEqual(JSON.parse(latest().inventory), inventory);

    const put = t.mock.fn();
    const bucket = wrapR2Bucket({
      get: () => 'body', head: () => 'metadata', list: () => 'page', put,
    }, env, { now: () => at(1) });
    assert.equal(await bucket.get('item'), 'body');
    assert.equal(await bucket.head('item'), 'metadata');
    assert.equal(await bucket.list(), 'page');
    await assert.rejects(bucket.put('item', 'x'), { code: 'COST_GUARD_EXHAUSTED', status: 429 });
    assert.equal(put.mock.callCount(), 0);
    assert.deepEqual(guard(), {
      ...before, class_a_used: before.class_a_used + 1, class_b_used: before.class_b_used + 2,
    });

    await scan(2);
    assert.equal(guard().storage_bytes_reserved, cap);
    inventory.TURNPO_MEDIA.bytes = GiB;
    await scan(3);
    assert.equal(guard().storage_bytes_reserved, cap);
    await scan(4);
    assert.equal(guard().storage_bytes_reserved, initial);
    await scan(5);
    assert.equal(guard().storage_bytes_reserved, initial);
  });
}

for (const pending of [0, 7 * MiB]) {
  test('one spike and two low scans reverse only the correction with ' + pending / MiB + ' MiB pending', async t => {
    const { env, guard, inventory, scan } = fixture(t);
    if (pending) await reserveR2Usage(env, 'put', { bytes: pending, now: start + 1 });
    const held = guard();
    inventory.TURNPO_MEDIA.bytes = cap + 1 - 4 * GiB;
    const correction = await scan(1);
    assert.equal(correction.addedBytes, cap - held.storage_bytes_reserved);
    assert.equal(guard().storage_bytes_reserved, cap);

    inventory.TURNPO_MEDIA.bytes = GiB;
    assert.equal((await scan(2)).releasedBytes, 0);
    assert.equal(guard().storage_bytes_reserved, cap);
    assert.equal((await scan(3)).releasedBytes, correction.addedBytes);
    assert.equal(guard().storage_bytes_reserved, initial + pending);
    assert.equal((await scan(4)).releasedBytes, 0);
    assert.equal(guard().storage_bytes_reserved, initial + pending);
    assert.equal(guard().upload_bytes_used, held.upload_bytes_used);
  });
}

test('a confirmed decline after correction leaves an outstanding PUT fully reserved', async t => {
  const { env, guard, inventory, scan } = fixture(t);
  const growth = 256 * MiB;
  const pending = 11 * MiB;
  inventory.MAPKAI_FINANCE_MEDIA.bytes += growth;
  await scan(1);
  await scan(2);
  assert.equal(guard().storage_bytes_reserved, initial + growth);
  const held = await reserveR2Usage(env, 'put', { bytes: pending, now: at(2) + 1 });
  inventory.MAPKAI_FINANCE_MEDIA.bytes -= growth;
  await scan(3);
  assert.equal(guard().storage_bytes_reserved, held.storage_bytes_reserved);
  await scan(4);
  assert.equal(guard().storage_bytes_reserved, initial + pending);
  await scan(5);
  assert.equal(guard().storage_bytes_reserved, initial + pending);
  assert.equal(guard().upload_bytes_used, held.upload_bytes_used);
});

for (const growth of [5 * MiB, 12 * MiB]) test('pending PUT survives independent growth of ' + growth + ' and reversal', async t => {
  const { env, guard, inventory, scan } = fixture(t);
  const pending = 7 * MiB;
  const held = await reserveR2Usage(env, 'put', { bytes: pending, now: start + 1 });
  inventory.TURNPO_EMBA_MEDIA.bytes += growth;
  const correction = await scan(1);
  assert.equal(correction.addedBytes, growth);
  assert.equal(guard().storage_bytes_reserved, initial + pending + growth);
  await scan(2);
  assert.equal(guard().storage_bytes_reserved, initial + pending + growth);

  inventory.TURNPO_EMBA_MEDIA.bytes -= growth;
  await scan(3);
  assert.equal(guard().storage_bytes_reserved, initial + pending + growth);
  const reversal = await scan(4);
  assert.equal(reversal.releasedBytes, growth);
  assert.equal(guard().storage_bytes_reserved, initial + pending);
  await scan(5);
  assert.equal(guard().storage_bytes_reserved, initial + pending);
  assert.equal(guard().upload_bytes_used, held.upload_bytes_used);
});

test('preview growth covering a production decline cannot lower the reservation', async t => {
  const { guard, inventory, scan } = fixture(t);
  inventory.MAPKAI_REVIEW_MEDIA.bytes -= 32 * MiB;
  inventory.MAPKAI_PREVIEW_MEDIA = { count: 1, bytes: 48 * MiB };
  await scan(1);
  assert.equal(guard().storage_bytes_reserved, initial + 16 * MiB);
  await scan(2);
  assert.equal(guard().storage_bytes_reserved, initial + 16 * MiB);
  inventory.MAPKAI_PREVIEW_MEDIA = { count: 0, bytes: 0 };
  await scan(3);
  await scan(4);
  assert.equal(guard().storage_bytes_reserved, initial + 16 * MiB);
});

test('a legacy batch adding a large file and replacing a small one does not double-reserve the batch', async t => {
  const { env, guard, latest, scan } = fixture(t);
  const received = 512 * MiB;
  const overwritten = 1024;
  await reserveR2Usage(env, 'put', { bytes: received, now: start + 1 });
  const billed = guard().storage_bytes_reserved;
  for (const [name, bucket] of Object.entries(env)) {
    if (!name.endsWith('_MEDIA')) continue;
    const list = bucket.list;
    bucket.list = async () => {
      const { objects } = await list();
      const old = objects.map(o => ({ ...o, uploaded: new Date(start - 1) }));
      if (name === 'MAPKAI_REVIEW_MEDIA') {
        old[0].size -= overwritten;
        old.push({ size: received, storageClass: 'Standard', uploaded: new Date(start + 1) });
      }
      return { objects: old, truncated: false };
    };
  }
  const first = await scan(1);
  assert.equal(first.addedBytes, 0);
  assert.equal(first.releasedBytes, 0);
  const second = await scan(2);
  assert.equal(second.confirmedBytes, 0);
  assert.equal(second.releasedBytes, 0);
  assert.equal(second.outstandingBytes, overwritten);
  assert.equal(guard().storage_bytes_reserved, billed);
  assert.doesNotMatch(latest().inventory, /recent|uploaded/);
});

test('an upload racing the last LIST wins over a stale upward correction and its receipt', async t => {
  const { env, guard, inventory, latest, scan } = fixture(t);
  inventory.TURNPO_MEDIA.bytes += 512 * MiB;
  const original = latest();
  const last = env.TURNPO_PROFILE_MEDIA.list;
  let concurrent;
  env.TURNPO_PROFILE_MEDIA.list = async () => {
    await reserveR2Usage(env, 'put', { bytes: 64 * MiB, now: at(1) + 1 });
    concurrent = guard();
    return last();
  };
  assert.equal((await scan(1)).status, 'conflict');
  assert.equal(concurrent.storage_bytes_reserved, initial + 64 * MiB);
  assert.deepEqual(guard(), concurrent);
  assert.deepEqual(latest(), original);
});
