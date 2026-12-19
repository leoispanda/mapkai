import test from 'node:test';
import assert from 'node:assert/strict';
import { BUCKETS } from './inventory.mjs';
import { bootstrap, MIN_INTERVAL, plan } from './ledger.mjs';
import { COST_GUARD_LIMITS as limits } from '../cloudflare-cost-guard/shared/cost-guard.mjs';

const start = Date.UTC(2026, 11, 18);
const GiB = 1024 ** 3;
const inventory = (delta = 0, preview = 0) => {
  const values = Object.fromEntries(Object.keys(BUCKETS).map(key => [key, { count: 10, bytes: GiB }]));
  values.MAPKAI_FINANCE_MEDIA.bytes += delta;
  values.MAPKAI_PREVIEW_MEDIA = { count: preview ? 1 : 0, bytes: preview };
  return values;
};
const ledger = { storage_bytes_reserved: 7 * GiB, upload_bytes_used: 123, cycle_start: '2026-12-07' };
const initial = (params = {}) => bootstrap({
  ledger, inventory: inventory(), nowMs: start, releasedBytes: GiB, ...params,
});
const observe = (previous, snapshot, changes = {}) => plan({
  previous, nowMs: previous.observed_at + MIN_INTERVAL, inventory: snapshot,
  ledger: { ...ledger, storage_bytes_reserved: previous.after_bytes, ...changes },
});

test('one-off audit preserves the unexplained balance and rejects unsupported claims', () => {
  const row = initial();
  assert.equal(row.buffer_bytes, GiB);
  assert.equal(row.after_bytes, 6 * GiB);
  assert.equal(row.basis_bytes, 5 * GiB);
  for (const releasedBytes of [-1, 0.1, 2 * GiB + 1, NaN]) assert.throws(() => initial({ releasedBytes }));
  for (const storage_bytes_reserved of [0, 4 * GiB, limits.storageBytes + 1]) {
    assert.throws(() => initial({ ledger: { ...ledger, storage_bytes_reserved } }));
  }
  assert.throws(() => initial({ inventory: { ...inventory(), EXTRA: {} } }));
  assert.throws(() => initial({ inventory: { ...inventory(), TURNPO_MEDIA: { count: 0, bytes: 0 } } }));
  assert.throws(() => observe({ ...row, inventory: '{}' }, inventory()));
});

test('preview never funds production credits and its growth raises the storage floor', () => {
  const row = initial({ inventory: inventory(0, 12345) });
  const a = observe(row, inventory());
  const b = observe(a, inventory());
  assert.equal(b.after_bytes, row.after_bytes);
  const c = observe(b, inventory(-20000, 25000));
  const d = observe(c, inventory(-20000, 25000));
  assert.equal(d.after_bytes, row.after_bytes - (20000 - 25000 + 12345));
});

test('pending or failed uploads remain reserved, even when confirmed deletions coexist', () => {
  const row = initial();
  const extra = { upload_bytes_used: 456, storage_bytes_reserved: row.after_bytes + 333 };
  const a = observe(row, inventory(-100), extra);
  const b = observe(a, inventory(-100), extra);
  assert.equal(b.after_bytes, row.after_bytes + 333 - 100);
  const c = observe(b, inventory(233), { upload_bytes_used: 456 });
  const d = observe(c, inventory(233), { upload_bytes_used: 456 });
  assert.equal(d.after_bytes, b.after_bytes);
  assert.equal(d.basis_bytes, 5 * GiB + 233);
});

test('a changing per-bucket distribution or upload counter restarts confirmation', () => {
  const a = observe(initial(), inventory(-100));
  const shifted = inventory(-110);
  shifted.TURNPO_MEDIA.bytes += 10;
  const b = observe(a, shifted);
  const c = observe(b, shifted, { upload_bytes_used: 124, storage_bytes_reserved: b.after_bytes + 1 });
  for (const row of [a, b, c]) assert.equal(row.after_bytes, row.before_bytes);
  const d = observe(c, shifted, { upload_bytes_used: 124 });
  assert.equal(d.before_bytes - d.after_bytes, 100);
});

test('storage never falls below the guard minimum and a capped decrease is consumed once', () => {
  const tiny = inventory();
  for (const part of Object.values(tiny)) part.bytes = part.count;
  const a = observe(initial(), tiny);
  const b = observe(a, tiny);
  assert.equal(b.after_bytes, limits.initialStorageBytes);
  const extra = { upload_bytes_used: 456, storage_bytes_reserved: b.after_bytes + 333 };
  assert.equal(observe(observe(b, tiny, extra), tiny, extra).after_bytes, extra.storage_bytes_reserved);
});

test('new cycle requires fresh confirmation, old or inconsistent cycles cannot release', () => {
  const a = observe(initial(), inventory(-100));
  const next = { ...ledger, cycle_start: '2027-01-07', upload_bytes_used: 0, storage_bytes_reserved: a.after_bytes };
  const nowMs = Date.UTC(2027, 0, 7);
  const check = (previous, ledger, time) => plan({ previous, ledger, nowMs: time, inventory: inventory(-100) });
  assert.throws(() => check(a, ledger, nowMs));
  const b = check(a, next, nowMs);
  assert.equal(b.after_bytes, a.after_bytes);
  assert.equal(check(b, next, nowMs + MIN_INTERVAL).after_bytes, a.after_bytes - 100);
});
