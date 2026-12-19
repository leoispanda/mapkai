import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { sqliteBinding } from '../../scripts/fixtures/d1-sqlite.mjs';
import {
  COST_GUARD_LIMITS, COST_GUARD_RESERVATION_SQL, COST_GUARD_SCHEMA_SQL,
  R2_OUTCOMES_SCHEMA_SQL, wrapR2Bucket,
} from '../cloudflare-cost-guard/shared/cost-guard.mjs';

const dec = Date.UTC(2026, 11, 19);
const conditional = { onlyIf: { etagDoesNotMatch: '*' } };

function fixture(t) {
  const { sqlite } = sqliteBinding();
  t.after(() => sqlite.close());
  sqlite.exec(COST_GUARD_SCHEMA_SQL);
  sqlite.exec(R2_OUTCOMES_SCHEMA_SQL);
  const receipts = [];
  const db = {
    write: (sql, params) => sqlite.prepare(sql).get(...params) ?? null,
    prepare(sql) {
      return { bind: (...params) => ({ async first() {
        if (sql === COST_GUARD_RESERVATION_SQL) {
          const numbered = Object.fromEntries(params.map((value, i) => ['?' + (i + 1), value]));
          return sqlite.prepare(sql).get(numbered) ?? null;
        }
        receipts.push({ sql, params });
        return db.write(sql, params);
      } }) };
    },
  };
  return {
    sqlite, receipts, db,
    bucket: (native, now = () => dec) => wrapR2Bucket(native, { CLOUDFLARE_COST_DB: db }, { now }),
    guard: () => sqlite.prepare('SELECT * FROM cloudflare_cost_guard').get(),
    rows: () => sqlite.prepare('SELECT * FROM r2_put_outcomes ORDER BY cycle_start, upload_end').all().map(row => ({ ...row })),
  };
}

test('successful and rejected conditional PUTs record only the exact byte ranges, once', async t => {
  const { bucket, receipts, db, guard, rows } = fixture(t);
  const stored = { size: 3, key: 'private-object' };
  const writes = t.mock.fn(() => writes.mock.callCount() === 0 ? stored : null);
  const wrapped = bucket({ put: writes });
  assert.equal(await wrapped.put('private-object', '€'), stored);
  assert.equal(await wrapped.put('second-object', 'ab', conditional), null);
  assert.equal(writes.mock.callCount(), 2);
  assert.deepEqual(receipts.map(r => r.params), [['2026-12-07', 3, 3, 'stored'], ['2026-12-07', 5, 2, 'rejected']]);
  assert.equal(db.write(receipts[0].sql, receipts[0].params), null);
  assert.equal(db.write(receipts[0].sql, ['2026-12-07', 3, 3, 'rejected']), null);
  assert.deepEqual(rows(), [
    { cycle_start: '2026-12-07', upload_end: 3, bytes: 3, outcome: 'stored' },
    { cycle_start: '2026-12-07', upload_end: 5, bytes: 2, outcome: 'rejected' },
  ]);
  assert.equal(guard().upload_bytes_used, 5);
  assert.equal(guard().storage_bytes_reserved, COST_GUARD_LIMITS.initialStorageBytes + 5);
  assert.equal(guard().class_a_used, 2);
  assert.equal(guard().class_b_used, 0);
});

test('out-of-order completions and monthly resets use each original reservation', async t => {
  const { bucket, rows } = fixture(t);
  let now = dec;
  const pending = Promise.withResolvers();
  const wrapped = bucket({ put: key => key === 'first' ? pending.promise : { size: 2 } }, () => now);
  const first = wrapped.put('first', 'aa');
  await setImmediate();
  await wrapped.put('second', 'bb');
  now = Date.UTC(2027, 0, 7);
  await wrapped.put('next', 'cc');
  pending.resolve({ size: 2 });
  await first;
  assert.deepEqual(rows().map(({ cycle_start, upload_end }) => [cycle_start, upload_end]),
    [['2026-12-07', 2], ['2026-12-07', 4], ['2027-01-07', 2]]);
});

test('exceptions, timeouts and ambiguous native responses keep reservations open', async t => {
  const { bucket, receipts, rows, guard } = fixture(t);
  const responses = [undefined, null, false, 'saved', {}, { size: 2 }, { size: '1' },
    { size: 1, success: false }, { get size() { throw new Error('Unreadable response'); } }];
  for (const result of responses) assert.equal(await bucket({ put: () => result }).put('sample', 'a'), result);
  const error = new Error('R2 timeout');
  for (const put of [() => { throw error; }, () => Promise.reject(error)]) {
    await assert.rejects(bucket({ put }).put('sample', 'b', conditional), reason => reason === error);
  }
  assert.equal(guard().upload_bytes_used, responses.length + 2);
  assert.equal(guard().storage_bytes_reserved, COST_GUARD_LIMITS.initialStorageBytes + responses.length + 2);
  assert.deepEqual(receipts, []);
  assert.deepEqual(rows(), []);
});

test('zero-byte PUTs, reads, listings and deletes never close a byte range', async t => {
  const { bucket, receipts, guard } = fixture(t);
  const ok = () => ({ size: 0 });
  const wrapped = bucket({ put: ok, get: ok, head: ok, list: ok, delete: ok });
  await wrapped.put('zero', '');
  await wrapped.get('read');
  await wrapped.head('metadata');
  await wrapped.list();
  await wrapped.delete('delete');
  assert.equal(guard().upload_bytes_used, 0);
  assert.equal(guard().class_a_used, 2);
  assert.equal(guard().class_b_used, 2);
  assert.deepEqual(receipts, []);
});

test('receipt timer is cleared after success, D1 failure and timeout, including late rejection', async t => {
  const { bucket, db, guard, rows } = fixture(t);
  const timers = new Map();
  const start = t.mock.method(globalThis, 'setTimeout', (callback, ms) => {
    const handle = {};
    timers.set(handle, { callback, ms });
    return handle;
  });
  const clear = t.mock.method(globalThis, 'clearTimeout', handle => timers.delete(handle));
  const result = { size: 1 };
  const wrapped = bucket({ put: () => result });
  assert.equal(await wrapped.put('stored', 'a'), result);
  assert.equal(timers.size, 0);
  db.write = async () => { throw new Error('D1 unavailable'); };
  assert.equal(await wrapped.put('receipt-failed', 'b'), result);
  assert.equal(timers.size, 0);
  const delayed = Promise.withResolvers();
  db.write = () => delayed.promise;
  const uploading = bucket({ put: () => null }).put('rejected', 'c', conditional);
  await setImmediate();
  assert.equal(timers.size, 1);
  const [timer] = timers.values();
  assert.equal(timer.ms, 1000);
  timer.callback();
  assert.equal(await uploading, null);
  delayed.reject(new Error('Delayed D1 rejection'));
  await setImmediate();
  assert.equal(timers.size, 0);
  assert.equal(start.mock.callCount(), 3);
  assert.equal(clear.mock.callCount(), 3);
  assert.equal(rows().length, 1);
  assert.equal(guard().upload_bytes_used, 3);
});

test('missing table and a reservation-only CLI adapter leave the PUT result unchanged', async t => {
  const { bucket, db, sqlite, guard } = fixture(t);
  sqlite.exec('DROP TABLE r2_put_outcomes');
  const stored = { size: 3 };
  const wrapped = bucket({ put: () => stored });
  assert.equal(await wrapped.put('unmigrated', 'abc'), stored);
  const prepare = db.prepare;
  db.prepare = sql => {
    if (sql !== COST_GUARD_RESERVATION_SQL) throw new Error('Unsupported statement');
    return prepare(sql);
  };
  assert.equal(await wrapped.put('cli', 'def'), stored);
  assert.equal(guard().storage_bytes_reserved, COST_GUARD_LIMITS.initialStorageBytes + 6);
});

test('schema rejects invalid endpoints, overlong ranges and unsupported states', t => {
  const { sqlite } = fixture(t);
  const insert = sqlite.prepare('INSERT INTO r2_put_outcomes VALUES (?, ?, ?, ?)');
  const cycle = '2026-12-07';
  for (const params of [['2026-13-07', 3, 1, 'stored'], ['2026-12-01', 1, 1, 'stored'],
    [cycle, 1, 0, 'stored'], [cycle, 2, 3, 'stored'], [cycle, 3, 1.5, 'stored'], [cycle, 2.5, 1, 'stored'],
    [cycle, COST_GUARD_LIMITS.uploadBytes + 1, 1, 'stored'], [cycle, 3, 2, 'unknown']]) {
    assert.throws(() => insert.run(...params), /constraint/i);
  }
});
