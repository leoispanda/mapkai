import {
  COST_GUARD_KEY, COST_GUARD_RESERVATION_SQL, R2_PUT_OUTCOME_SQL,
} from '../../functions/_shared/cost-guard.js';

const current = 'SELECT guard_key, cycle_start, class_a_used, class_b_used, upload_bytes_used, storage_bytes_reserved, updated_at FROM cloudflare_cost_guard WHERE guard_key = ? LIMIT 1';

// For trusted local batch tools. The caller supplies only the authenticated
// transport. Every SQL statement and its parameter count are fixed here.
export function createReleaseLedger(execute) {
  let lastLedger = null;
  async function first(sql, params) {
    const data = await execute(sql, params);
    if (!Array.isArray(data) || data.length !== 1 || data[0]?.success !== true
      || !Array.isArray(data[0].results) || data[0].results.length > 1) {
      throw new Error('Invalid cost ledger response');
    }
    const row = data[0].results[0] ?? null;
    // The local recovery journal must retain the counters, never {recorded: 1}.
    if (sql !== R2_PUT_OUTCOME_SQL) lastLedger = row;
    return row;
  }

  return Object.freeze({
    read: () => first(current, [COST_GUARD_KEY]),
    get lastLedger() { return lastLedger; },
    prepare(sql) {
      const reservation = sql === COST_GUARD_RESERVATION_SQL;
      if (!reservation && sql !== R2_PUT_OUTCOME_SQL) throw new Error('Unsupported cost ledger statement');
      return { bind(...params) {
        if (params.length !== (reservation ? 12 : 4)) throw new Error('Invalid cost ledger bindings');
        return { first: () => first(sql, params) };
      } };
    },
  });
}
