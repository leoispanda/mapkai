// One lifetime allowance in D1, independent of browser, date, deploy and key rotation.
// Each integer unit is $0.0000001. Never round a request to cents before summing it.
const perDollar = 10_000_000;
const budget = 10 * perDollar;
export const astraModel = 'gpt-6.3-astra';

// Standard short-context text. See developers.openai.com/api/docs/models/gpt-6.3-astra
// and /api/docs/guides/prompt-caching. Reads and writes are subsets of input.
const rate = { input: 80, cached: 4, write30m: 100, write12h: 200, output: 400 };
const setup = `CREATE TABLE IF NOT EXISTS pdc_astra_calls (
  request_id TEXT NOT NULL, attempt INTEGER NOT NULL, meeting_id TEXT NOT NULL,
  created_at INTEGER NOT NULL, reserved INTEGER NOT NULL CHECK (reserved > 0),
  charged INTEGER CHECK (charged >= 0),
  input_tokens INTEGER, cached_tokens INTEGER, write_30m INTEGER, write_12h INTEGER, output_tokens INTEGER,
  PRIMARY KEY (request_id, attempt)
)`;

// The INSERT and balance check run as a single D1 write. Uncertain requests
// remain reserved across restarts. Only a confirmed result can release a hold.
const insert = `INSERT INTO pdc_astra_calls
  (request_id, attempt, meeting_id, created_at, reserved)
  SELECT ?1, ?2, ?3, unixepoch(), ?4
  WHERE (SELECT COALESCE(SUM(COALESCE(charged, reserved)), 0) FROM pdc_astra_calls) + ?4 <= ?5
  ON CONFLICT(request_id, attempt) DO NOTHING RETURNING reserved`;

export function astraError(code, status = 503) {
  return Object.assign(new Error(code), { code, status });
}

export function priceUsage(usage) {
  const d = usage?.input_tokens_details || {};
  const input = usage?.input_tokens;
  const output = usage?.output_tokens;
  const cached = d.cached_tokens ?? 0;
  const writes = d.cache_write_tokens ?? 0;
  // We request only the 30m lifetime. Account for both when itemized.
  const short = d.cache_write_tokens_details?.ttl_30m_tokens ?? writes;
  const long = d.cache_write_tokens_details?.ttl_12h_tokens ?? 0;
  if (![input, output, cached, writes, short, long].every(n => Number.isSafeInteger(n) && n >= 0)
    || input === 0 || input > 272000 || output > 128000 || cached + writes > input
    || short + long !== writes) throw astraError('ASTRA_USAGE_PENDING');
  const charged = (input - cached - writes) * rate.input + cached * rate.cached +
    short * rate.write30m + long * rate.write12h + output * rate.output;
  return { charged, input, cached, short, long, output };
}

export async function astraLedger(db, meetingId, requestId) {
  const ready = await db.prepare(setup).run();
  if (!ready?.success) throw astraError('ASTRA_UNAVAILABLE');
  let attempt = 0;
  async function reserve(body, maxOutput) {
    // Text only, no tools, previous_response_id or remote files. Allow one token
    // per UTF-8 byte of the entire payload plus framing, at the 30m write rate.
    const maxInput = new TextEncoder().encode(body).length + 4096;
    if (maxInput > 272000 || !Number.isSafeInteger(maxOutput) || maxOutput < 1 || maxOutput > 8000)
      throw astraError('ASTRA_UNAVAILABLE');
    const reserved = maxInput * rate.write30m + maxOutput * rate.output;
    const seq = ++attempt;
    const row = await db.prepare(insert).bind(requestId, seq, meetingId, reserved, budget).first();
    if (!row) {
      const duplicate = await db.prepare('SELECT 1 AS found FROM pdc_astra_calls WHERE request_id = ? AND attempt = ?')
        .bind(requestId, seq).first();
      throw duplicate ? astraError('ASTRA_DUPLICATE', 409) : astraError('ASTRA_BUDGET_LIMIT', 402);
    }
    if (row.reserved !== reserved) throw astraError('ASTRA_UNAVAILABLE');
    return async function settle(usage) {
      // null is reserved for an explicit rejection before generation.
      const cost = usage === null ? { charged: 0 } : priceUsage(usage);
      const stored = await db.prepare(`UPDATE pdc_astra_calls SET charged = ?, input_tokens = ?,
        cached_tokens = ?, write_30m = ?, write_12h = ?, output_tokens = ?
        WHERE request_id = ? AND attempt = ? AND charged IS NULL RETURNING charged`)
        .bind(cost.charged, cost.input ?? null, cost.cached ?? null, cost.short ?? null,
          cost.long ?? null, cost.output ?? null, requestId, seq).first();
      if (stored?.charged !== cost.charged) throw astraError('ASTRA_USAGE_PENDING');
    };
  }
  async function summary() {
    const row = await db.prepare(`WITH target AS (
        SELECT COALESCE(NULLIF(?1, ''), (SELECT meeting_id FROM pdc_astra_calls ORDER BY rowid DESC LIMIT 1), '') AS id
      )
      SELECT (SELECT id FROM target) AS meetingId,
        COALESCE(SUM(charged),0) AS spent,
        COALESCE(SUM(reserved) FILTER (WHERE charged IS NULL),0) AS held,
        COALESCE(SUM(charged) FILTER (WHERE meeting_id = target.id),0) AS meeting,
        COALESCE(SUM(reserved) FILTER (WHERE meeting_id = target.id AND charged IS NULL),0) AS meetingHeld,
        COUNT(input_tokens) FILTER (WHERE meeting_id = target.id) AS calls,
        COALESCE(SUM(input_tokens) FILTER (WHERE meeting_id = target.id),0) AS inputTokens,
        COALESCE(SUM(output_tokens) FILTER (WHERE meeting_id = target.id),0) AS outputTokens,
        COALESCE(SUM(cached_tokens) FILTER (WHERE meeting_id = target.id),0) AS cachedTokens
      FROM pdc_astra_calls CROSS JOIN target`).bind(meetingId).first();
    if (!row || !Number.isSafeInteger(row.spent) || !Number.isSafeInteger(row.held)) throw astraError('ASTRA_UNAVAILABLE');
    return {
      meetingId: row.meetingId, calls: row.calls, inputTokens: row.inputTokens,
      cachedTokens: row.cachedTokens, outputTokens: row.outputTokens,
      budgetUsd: budget / perDollar, meetingUsd: row.meeting / perDollar,
      spentUsd: row.spent / perDollar, heldUsd: row.held / perDollar,
      meetingHeldUsd: row.meetingHeld / perDollar,
      remainingUsd: Math.max(0, budget - row.spent - row.held) / perDollar,
    };
  }
  return { reserve, summary };
}
