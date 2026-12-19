import { COST_GUARD_KEY, COST_GUARD_LIMITS as limits, billingCycleStart, R2_OUTCOMES_SCHEMA_SQL } from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { BUCKETS } from './inventory.mjs';

export const SCHEMA = `CREATE TABLE IF NOT EXISTS r2_reconciliation (
  seq INTEGER PRIMARY KEY CHECK(seq > 0),
  run_id TEXT NOT NULL UNIQUE,
  observed_at INTEGER NOT NULL,
  cycle_start TEXT NOT NULL,
  upload_bytes INTEGER NOT NULL CHECK(upload_bytes >= 0),
  before_bytes INTEGER NOT NULL CHECK(before_bytes BETWEEN ${limits.initialStorageBytes} AND ${limits.storageBytes}),
  after_bytes INTEGER NOT NULL CHECK(after_bytes BETWEEN ${limits.initialStorageBytes} AND ${limits.storageBytes}),
  basis_bytes INTEGER NOT NULL CHECK(basis_bytes >= 0),
  buffer_bytes INTEGER NOT NULL CHECK(buffer_bytes >= 0),
  inventory TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('bootstrap','observing','settled')),
  confirmed_bytes INTEGER CHECK(confirmed_bytes BETWEEN 0 AND ${limits.uploadBytes}),
  protected_bytes INTEGER NOT NULL DEFAULT 0 CHECK(protected_bytes BETWEEN 0 AND ${limits.storageBytes})
)`;

// Run once, as a single D1 batch. Retain the original audit as a read-only
// snapshot. No changes to the guard table used by live requests.
export const UPGRADE = [
  R2_OUTCOMES_SCHEMA_SQL,
  'ALTER TABLE r2_reconciliation RENAME TO r2_reconciliation_v1',
  SCHEMA,
  `INSERT INTO r2_reconciliation
    (seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
     basis_bytes, buffer_bytes, inventory, status)
   SELECT seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
     basis_bytes, buffer_bytes, inventory, status FROM r2_reconciliation_v1`,
];

export const MIN_INTERVAL = 60 * 60 * 1000;
// The initial manual audit is already settled. The first scheduled run can
// establish an observation immediately, but cannot confirm a new drop yet.
export function due(previous, nowMs) {
  return nowMs > previous.observed_at &&
    (previous.status === 'bootstrap' || previous.confirmed_bytes === null ||
      nowMs - previous.observed_at >= MIN_INTERVAL);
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
  check(valid(total + 2 * limits.storageBytes));
  return {
    total, managed,
    row: { run_id: crypto.randomUUID(), observed_at: nowMs, cycle_start,
      upload_bytes, before_bytes, after_bytes: before_bytes, inventory: json, confirmed_bytes: 0, protected_bytes: 0 },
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

export function plan({ previous, ledger, inventory, nowMs, confirmed = 0, anchor = previous, listed = 0 }) {
  const { total, managed, row } = observation(ledger, inventory, nowMs);
  check(valid(previous.seq) && previous.seq > 0 && valid(previous.observed_at));
  check(valid(previous.buffer_bytes) && previous.buffer_bytes <= limits.storageBytes && valid(previous.basis_bytes));
  check(valid(previous.after_bytes) && previous.after_bytes >= limits.initialStorageBytes && previous.after_bytes <= row.before_bytes);
  check(valid(previous.protected_bytes) && previous.protected_bytes <= limits.storageBytes);
  const start = anchor.cycle_start === row.cycle_start ? anchor.upload_bytes : 0;
  check(valid(start) && valid(confirmed) && confirmed <= row.upload_bytes - start);
  check(valid(previous.upload_bytes) && previous.upload_bytes <= limits.uploadBytes);
  check(['bootstrap', 'observing', 'settled'].includes(previous.status));
  check(previous.cycle_start <= row.cycle_start && (previous.cycle_start !== row.cycle_start
    || previous.upload_bytes <= row.upload_bytes));
  const last = summarize(JSON.parse(previous.inventory));
  check(last.json === previous.inventory && (last.total <= previous.after_bytes || previous.after_bytes === limits.storageBytes));
  if (previous.status !== 'observing') check(previous.basis_bytes === last.managed);
  if (!due(previous, nowMs)) return null;

  const stable = row.inventory === previous.inventory && previous.cycle_start === row.cycle_start
    && previous.confirmed_bytes !== null && (previous.status === 'observing' ? previous.confirmed_bytes : 0) === confirmed
    && previous.after_bytes === row.before_bytes && previous.upload_bytes === row.upload_bytes;
  // A completion arriving between observations can resolve a provisional
  // hold in this interval, but cannot spend a hold from a closed interval.
  const resolved = previous.status === 'observing' && previous.cycle_start === row.cycle_start
    ? Math.max(0, confirmed - (previous.confirmed_bytes ?? 0)) : 0;
  const hold = Math.max(anchor.protected_bytes, previous.protected_bytes - resolved);
  const next = { ...row, seq: previous.seq + 1, status: 'observing', confirmed_bytes: confirmed,
    basis_bytes: previous.basis_bytes, buffer_bytes: previous.buffer_bytes, protected_bytes: hold };
  const physical = total + previous.buffer_bytes;
  const floor = Math.max(limits.initialStorageBytes, physical + hold);
  const uncertain = row.upload_bytes - start - confirmed;
  const growth = managed - previous.basis_bytes - confirmed;
  // Partial growth does not establish that the remaining PUTs finished.
  // In particular a separate bucket can grow while another writer is paused.
  const gross = row.upload_bytes - start;
  const replacement = valid(listed) && listed <= gross && listed > managed - previous.basis_bytes;
  const partial = growth > 0 && growth < uncertain && !replacement;
  // An unmetered increase must not leave space open for additional PUTs.
  // Above-cap ledger values also disable reads, so record the actual amount
  // in inventory and stop exactly at the existing guard ceiling.
  if (floor > row.before_bytes || partial) {
    // Independent growth must not eat an existing hold or simultaneously
    // pending PUT. Remember that hold even when the ledger hits the cap.
    const baseline = summarize(JSON.parse(anchor.inventory));
    const priorGap = anchor.after_bytes - Math.max(limits.initialStorageBytes, baseline.total + anchor.buffer_bytes);
    next.protected_bytes = Math.min(limits.storageBytes,
      Math.max(hold, Math.max(anchor.protected_bytes, priorGap) + uncertain));
    next.after_bytes = Math.min(Math.max(row.before_bytes, physical + next.protected_bytes), limits.storageBytes);
    if (next.after_bytes !== row.before_bytes || next.protected_bytes !== previous.protected_bytes) return next;
  }
  if (!stable) return next;

  // Retire only old bytes that disappeared, plus confirmed reservations
  // that did not result in net growth. Unresolved reservations stay charged.
  // Advancing the settled upload counter consumes this interval exactly once.
  // A transient high scan may have raised the ledger without ever settling
  // at that level. Remove at most the real top-up in this interval, excluding
  // all new reservations. Never infer a top-up across a counter reset.
  const topUp = anchor.cycle_start === row.cycle_start
    ? Math.max(0, row.before_bytes - anchor.after_bytes - (row.upload_bytes - start)) : 0;
  const eligible = Math.max(0, previous.basis_bytes + confirmed - managed) + topUp;
  const released = Math.min(eligible, Math.max(0, row.before_bytes - floor));
  return { ...next, status: 'settled', basis_bytes: managed, after_bytes: row.before_bytes - released };
}

// Execute together in one D1 batch. Only a fresh sequence with the same
// reservation and upload counters can insert a receipt. A random run ID ties
// its conditional debit to that insert. Concurrent reads and LISTs may proceed.
export function commitStatements(row) {
  const { seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
    basis_bytes, buffer_bytes, inventory, status, confirmed_bytes, protected_bytes } = row;
  const match = 'guard_key = ? AND cycle_start = ? AND upload_bytes_used = ? AND storage_bytes_reserved = ?';
  const expected = [COST_GUARD_KEY, cycle_start, upload_bytes, before_bytes];
  const statements = [{
    sql: `INSERT INTO r2_reconciliation
      (seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
       basis_bytes, buffer_bytes, inventory, status, confirmed_bytes, protected_bytes)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM cloudflare_cost_guard
      WHERE ${match} AND (SELECT COALESCE(MAX(seq), 0) FROM r2_reconciliation) = ?
      RETURNING seq`,
    params: [seq, run_id, observed_at, cycle_start, upload_bytes, before_bytes, after_bytes,
      basis_bytes, buffer_bytes, inventory, status, confirmed_bytes, protected_bytes, ...expected, seq - 1],
  }];
  if (after_bytes !== before_bytes) {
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
