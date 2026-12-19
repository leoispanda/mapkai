import {
  COST_GUARD_KEY, COST_GUARD_LIMITS as limits, billingCycleStart, resolveCostDatabase,
} from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { scanInventory, MAX_PAGES } from './inventory.mjs';
import { due, plan, commitStatements } from './ledger.mjs';

const listCeiling = limits.classA - 1000;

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

  const inventory = await scanInventory(env, () => db.prepare(chargeList).bind(
    nowMs, COST_GUARD_KEY, ledger.cycle_start, ledger.storage_bytes_reserved, ledger.upload_bytes_used, listCeiling,
  ).first());
  const row = plan({ previous, ledger, inventory, nowMs });
  if (!row) return { status: 'too_soon' };
  const results = await db.batch(commitStatements(row).map(({ sql, params }) => db.prepare(sql).bind(...params)));
  if (results.some(r => !r.success)) throw new Error('Audit failed');
  if (!results[0].results.length) return { status: 'conflict' };
  if (results.length === 2 && results[1].results[0]?.storage_bytes_reserved !== row.after_bytes) {
    throw new Error('Unexpected audit result');
  }
  return { status: row.status, seq: row.seq, releasedBytes: row.before_bytes - row.after_bytes };
}

export default {
  async scheduled(_controller, env) {
    try {
      console.log({ event: 'r2_reconciliation', ...await reconcile(env) });
    } catch {
      // Only aggregate outcomes belong in telemetry. Never echo provider errors.
      throw new Error('R2 reconciliation could not complete');
    }
  },
};
