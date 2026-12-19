import { COST_GUARD_KEY, COST_GUARD_LIMITS as limits, billingCycleStart } from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { BUCKETS } from './inventory.mjs';

export const SCHEMA = `CREATE TABLE IF NOT EXISTS r2_reconciliation (
  seq INTEGER PRIMARY KEY CHECK(seq > 0),
  run_id TEXT NOT NULL UNIQUE,
  observed_at INTEGER NOT NULL,
  cycle_start TEXT NOT NULL,
  upload_bytes INTEGER NOT NULL CHECK(upload_bytes >= 0),
  before_bytes INTEGER NOT NULL,
  after_bytes INTEGER NOT NULL CHECK(after_bytes >= ${limits.initialStorageBytes} AND after_bytes <= before_bytes),
  basis_bytes INTEGER NOT NULL CHECK(basis_bytes >= 0),
  buffer_bytes INTEGER NOT NULL CHECK(buffer_bytes >= 0),
  inventory TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('bootstrap','observing','settled'))
)`;

export const MIN_INTERVAL = 60 * 60 * 1000;
// The initial manual audit is already settled. The first scheduled run can
// establish an observation immediately, but cannot confirm a new drop yet.
export function due(previous, nowMs) {
  return nowMs > previous.observed_at &&
    (previous.status === 'bootstrap' || nowMs - previous.observed_at >= MIN_INTERVAL);
}
const valid = n => Number.isSafeInteger(n) && n >= 0;

function check(condition) {
  if (!condition) throw new Error('Invalid reconciliation state');
}

export function summarize(inventory) {
  const values = {};
  let total = 0;
  check(Object.keys(inventory).length === Object.keys(BUCKETS).length);
  for (const key of Object.keys(BUCKETS)) {
    const { count, bytes } = inventory[key];
    check(valid(count) && valid(bytes) && (count > 0 || (key === 'MAPKAI_PREVIEW_MEDIA' && bytes === 0)));
    total += bytes;
    values[key] = { count, bytes };
  }
  check(valid(total));
  return { total, managed: total - values.MAPKAI_PREVIEW_MEDIA.bytes, json: JSON.stringify(values) };
}

function observation(ledger, inventory, nowMs) {
  const { cycle_start, upload_bytes_used: upload_bytes, storage_bytes_reserved: before_bytes } = ledger;
  check(valid(nowMs) && billingCycleStart(nowMs) === cycle_start);
  check(valid(upload_bytes) && upload_bytes <= limits.uploadBytes);
  check(valid(before_bytes) && before_bytes >= limits.initialStorageBytes && before_bytes <= limits.storageBytes);
  const { total, managed, json } = summarize(inventory);
  check(total <= before_bytes);
  return {
    total, managed,
    row: { run_id: crypto.randomUUID(), observed_at: nowMs, cycle_start,
      upload_bytes, before_bytes, after_bytes: before_bytes, inventory: json },
  };
}

// Operator-only initialization. The first credit comes from independently
// verified deletion receipts. Preserve every unexplained byte as a buffer.
export function bootstrap({ ledger, inventory, nowMs, releasedBytes }) {
  const { total, managed, row } = observation(ledger, inventory, nowMs);
  const after = row.before_bytes - releasedBytes;
  check(valid(releasedBytes) && after >= Math.max(total, limits.initialStorageBytes));
  return { ...row, seq: 1, status: 'bootstrap', after_bytes: after,
    basis_bytes: managed, buffer_bytes: after - total };
}

export function plan({ previous, ledger, inventory, nowMs }) {
  const { total, managed, row } = observation(ledger, inventory, nowMs);
  check(valid(previous.seq) && previous.seq > 0 && valid(previous.observed_at));
  check(valid(previous.buffer_bytes) && valid(previous.basis_bytes) && previous.basis_bytes <= limits.storageBytes);
  check(valid(previous.after_bytes) && previous.after_bytes <= row.before_bytes);
  check(previous.cycle_start <= row.cycle_start && (previous.cycle_start !== row.cycle_start
    || previous.upload_bytes <= row.upload_bytes));
  const last = summarize(JSON.parse(previous.inventory));
  check(last.json === previous.inventory && last.total <= previous.after_bytes);
  if (!due(previous, nowMs)) return null;

  const stable = row.inventory === previous.inventory && previous.cycle_start === row.cycle_start
    && previous.after_bytes === row.before_bytes && previous.upload_bytes === row.upload_bytes;
  const next = { ...row, seq: previous.seq + 1, status: 'observing',
    basis_bytes: previous.basis_bytes, buffer_bytes: previous.buffer_bytes };
  if (!stable) return next;

  // A reservation can precede its PUT. Do not treat the gap between the
  // ledger and R2 as a deletion. Preview is metered separately and can only
  // raise the floor. A decline cannot be applied twice, even if capped.
  const floor = Math.max(limits.initialStorageBytes, total + previous.buffer_bytes);
  const drop = Math.max(0, previous.basis_bytes - managed);
  const released = Math.min(drop, Math.max(0, row.before_bytes - floor));
  return { ...next, status: 'settled', basis_bytes: managed, after_bytes: row.before_bytes - released };
}

// Execute together in one D1 batch. Only a fresh sequence with the same
// reservation and upload counters can insert a receipt. A random run ID ties
// its conditional debit to that insert. Concurrent reads and LISTs may proceed.
export function commitStatements(row) {
  const { seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
    basis_bytes, buffer_bytes, inventory, status } = row;
  const match = 'guard_key = ? AND cycle_start = ? AND upload_bytes_used = ? AND storage_bytes_reserved = ?';
  const expected = [COST_GUARD_KEY, cycle_start, upload_bytes, before_bytes];
  const statements = [{
    sql: `INSERT INTO r2_reconciliation
      (seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
       basis_bytes, buffer_bytes, inventory, status)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM cloudflare_cost_guard
      WHERE ${match} AND (SELECT COALESCE(MAX(seq), 0) FROM r2_reconciliation) = ?
      RETURNING seq`,
    params: [seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
      basis_bytes, buffer_bytes, inventory, status, ...expected, seq - 1],
  }];
  if (after_bytes < before_bytes) {
    statements.push({
      sql: `UPDATE cloudflare_cost_guard SET storage_bytes_reserved = ?, updated_at = MAX(updated_at, ?)
        WHERE ${match} AND EXISTS (SELECT 1 FROM r2_reconciliation
        WHERE seq = ? AND run_id = ? AND seq = (SELECT MAX(seq) FROM r2_reconciliation))
        RETURNING storage_bytes_reserved`,
      params: [after_bytes, observed_at, ...expected, seq, run_id],
    });
  }
  return statements;
}
