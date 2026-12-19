import {
  COST_GUARD_KEY, COST_GUARD_LIMITS as limits, billingCycleStart, resolveCostDatabase,
} from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { scanInventory, MAX_PAGES } from './inventory.mjs';
import { due, plan, commitStatements, summarize } from './ledger.mjs';

const listCeiling = limits.classA - 1000;

// Each non-empty PUT has a unique end position within its billing cycle.
// Only receipts visible BEFORE the scan, after the last settled position,
// can fund a reduction. Late receipts from a closed interval cannot be reused.
async function interval(db, previous, ledger) {
  const anchor = previous.status === 'observing'
    ? await db.prepare(`SELECT * FROM r2_reconciliation
        WHERE status IN ('bootstrap','settled') AND seq < ? ORDER BY seq DESC LIMIT 1`)
      .bind(previous.seq).first()
    : previous;
  if (!anchor || anchor.basis_bytes !== previous.basis_bytes || anchor.cycle_start > ledger.cycle_start) {
    throw new Error('Invalid settlement anchor');
  }
  const start = anchor.cycle_start === ledger.cycle_start ? anchor.upload_bytes : 0;
  const end = ledger.upload_bytes_used;
  if (!Number.isSafeInteger(start) || start < 0 || start > end) throw new Error('Invalid interval');
  if (start === end) return { anchor, confirmed: 0 };
  const result = await db.prepare(`SELECT COALESCE(SUM(bytes), 0) AS confirmed,
      COALESCE(MAX(prior_end > upload_end - bytes), 0) AS overlap
    FROM (SELECT bytes, upload_end, LAG(upload_end, 1, ?) OVER (ORDER BY upload_end) AS prior_end
      FROM r2_put_outcomes WHERE cycle_start = ? AND upload_end > ? AND upload_end <= ?)`)
    .bind(start, ledger.cycle_start, start, end).first();
  if (!result || result.overlap !== 0 || !Number.isSafeInteger(result.confirmed) ||
      result.confirmed < 0 || result.confirmed > end - start) throw new Error('Invalid receipts');
  return { anchor, confirmed: result.confirmed };
}

// Charge every attempted LIST, including failed pages. Maintenance may never
// initialize a missing ledger, roll a billing cycle or spend the last 1000 calls.
const chargeList = `UPDATE cloudflare_cost_guard SET
  class_a_used = class_a_used + 1, updated_at = MAX(updated_at, ?)
  WHERE guard_key = ? AND cycle_start = ? AND storage_bytes_reserved = ?
    AND upload_bytes_used = ? AND class_a_used >= 0 AND class_a_used < ?
  RETURNING class_a_used`;

export async function reconcile(env, nowMs = Date.now()) {
  const db = resolveCostDatabase(env);
  const previous = await db.prepare('SELECT * FROM r2_reconciliation ORDER BY seq DESC LIMIT 1').first();
  if (!previous) throw new Error('Missing audit baseline');
  if (!due(previous, nowMs)) return { status: 'too_soon' };
  const ledger = await db.prepare('SELECT * FROM cloudflare_cost_guard WHERE guard_key = ?')
    .bind(COST_GUARD_KEY).first();
  if (!ledger || ledger.cycle_start !== billingCycleStart(nowMs)) return { status: 'inactive' };
  if (ledger.class_a_used + MAX_PAGES > listCeiling) return { status: 'near_limit' };

  const { anchor, confirmed } = await interval(db, previous, ledger);
  const delta = ledger.upload_bytes_used - anchor.upload_bytes;
  const window = anchor.cycle_start === ledger.cycle_start && delta > confirmed
    ? { since: anchor.observed_at, until: nowMs } : null;
  const inventory = await scanInventory(env, () => db.prepare(chargeList).bind(
    nowMs, COST_GUARD_KEY, ledger.cycle_start, ledger.storage_bytes_reserved, ledger.upload_bytes_used, listCeiling,
  ).first(), window);
  // Legacy tools can upload a large file and replace a small catalog in
  // one run. Compare gross bytes, not just net growth, before adding a
  // second hold. Timestamps never count as receipts or increase credit.
  const recent = Object.entries(inventory).filter(([k]) => k !== 'MAPKAI_PREVIEW_MEDIA')
    .map(([, item]) => item.recent);
  const listed = window && recent.every(Number.isSafeInteger)
    ? recent.reduce((a, b) => a + b, 0) : 0;
  const row = plan({ previous, ledger, inventory, nowMs, confirmed, anchor, listed });
  if (!row) return { status: 'too_soon' };
  const results = await db.batch(commitStatements(row).map(({ sql, params }) => db.prepare(sql).bind(...params)));
  if (results.some(r => !r.success)) throw new Error('Audit failed');
  if (!results[0].results.length) return { status: 'conflict' };
  if (results.length === 2 && results[1].results[0]?.storage_bytes_reserved !== row.after_bytes) {
    throw new Error('Unexpected audit result');
  }
  const { total } = summarize(inventory);
  const floor = Math.max(limits.initialStorageBytes, total + row.buffer_bytes);
  return {
    status: row.status, seq: row.seq, confirmedBytes: confirmed,
    releasedBytes: Math.max(0, row.before_bytes - row.after_bytes),
    addedBytes: Math.max(0, row.after_bytes - row.before_bytes),
    outstandingBytes: Math.max(0, row.after_bytes - floor),
    uncoveredBytes: Math.max(0, total + row.buffer_bytes + row.protected_bytes - row.after_bytes),
  };
}

export default {
  async scheduled(_controller, env) {
    try {
      const report = { event: 'r2_reconciliation', ...await reconcile(env) };
      if (report.uncoveredBytes || (report.status === 'settled' && report.outstandingBytes)) {
        console.warn(report);
      } else {
        console.log(report);
      }
    } catch {
      // Only aggregate outcomes belong in telemetry. Never echo provider errors.
      throw new Error('R2 reconciliation could not complete');
    }
  },
};
