// One site-wide allowance per UTC day. D1 timestamps the reservation and tests
// the allowance with the same clock, including across simultaneous requests.
// Each integer unit is $0.0000001. Never round a request to cents before summing it.
const perDollar = 10_000_000;
const budget = 10 * perDollar;
export const astraModel = 'gpt-6.3-astra';

// Standard short-context text. See developers.openai.com/api/docs/models/gpt-6.3-astra
// and /api/docs/guides/prompt-caching. Reads and writes are subsets of input.
const rate = { input: 80, cached: 4, write30m: 100, write12h: 200, output: 400 };
const framingTokens = 4096;
export const councilOutputTokens = 16_000;
const minimumReservation = framingTokens * rate.write30m + councilOutputTokens * rate.output;
const setup = `CREATE TABLE IF NOT EXISTS pdc_astra_calls (
  request_id TEXT NOT NULL, attempt INTEGER NOT NULL, meeting_id TEXT NOT NULL,
  created_at INTEGER NOT NULL, reserved INTEGER NOT NULL CHECK (reserved > 0),
  charged INTEGER CHECK (charged >= 0),
  input_tokens INTEGER, cached_tokens INTEGER, write_30m INTEGER, write_12h INTEGER, output_tokens INTEGER,
  PRIMARY KEY (request_id, attempt)
)`;

// The INSERT and balance check run as a single D1 write. Uncertain requests
// remain reserved across restarts. Only a confirmed result can release a hold.
const today = "created_at >= unixepoch('now','start of day') AND created_at < unixepoch('now','start of day','+1 day')";
const committed = `SELECT COALESCE(SUM(COALESCE(charged, reserved)), 0) AS total FROM pdc_astra_calls WHERE ${today}`;
const insert = `INSERT INTO pdc_astra_calls
  (request_id, attempt, meeting_id, created_at, reserved)
  SELECT ?1, ?2, ?3, unixepoch(), ?4
  WHERE (${committed}) + ?4 <= ?5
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

// A public visitor can only retrieve their own receipt. Keep both the receipt
// secret and the raw meeting ID out of the database and URLs.
async function receiptKey(meetingId, receiptId) {
  const raw = new TextEncoder().encode(meetingId + ':' + receiptId);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function astraLedger(db, meetingId, requestId, receiptId = '') {
  const ready = await db.batch([
    db.prepare(setup),
    db.prepare('CREATE INDEX IF NOT EXISTS pdc_astra_time ON pdc_astra_calls(created_at)'),
    db.prepare('CREATE INDEX IF NOT EXISTS pdc_astra_meeting ON pdc_astra_calls(meeting_id)'),
  ]);
  if (ready?.length !== 3 || !ready.every(r => r?.success)) throw astraError('ASTRA_UNAVAILABLE');
  const key = meetingId ? await receiptKey(meetingId, receiptId) : '';
  let attempt = 0;
  function estimate(body, maxOutput) {
    // Text only, no tools, previous_response_id or remote files. Allow one token
    // per UTF-8 byte of the entire payload plus framing, at the 30m write rate.
    const maxInput = new TextEncoder().encode(body).length + framingTokens;
    if (maxInput > 272000) throw astraError('ASTRA_CONTEXT_LIMIT', 413);
    if (!Number.isSafeInteger(maxOutput) || maxOutput < 1 || maxOutput > councilOutputTokens)
      throw astraError('ASTRA_UNAVAILABLE');
    return maxInput * rate.write30m + maxOutput * rate.output;
  }
  async function checkCapacity(body, maxOutput) {
    // Do not consume a shared AI rate-limit slot once today's budget is spent.
    // The atomic INSERT still rechecks the amount after admission.
    const amount = estimate(body, maxOutput);
    const row = await db.prepare(committed).first();
    if (!Number.isSafeInteger(row?.total)) throw astraError('ASTRA_UNAVAILABLE');
    if (row.total + amount > budget) throw astraError('ASTRA_BUDGET_LIMIT', 402);
  }
  async function reserve(body, maxOutput) {
    const reserved = estimate(body, maxOutput);
    const seq = ++attempt;
    const row = await db.prepare(insert).bind(requestId, seq, key, reserved, budget).first();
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
    // A meeting can span midnight. Only the shared budget resets.
    const row = await db.prepare(`WITH daily AS (
      SELECT unixepoch('now','start of day','+1 day') AS resetAt,
        COALESCE(SUM(charged),0) AS spent,
        COALESCE(SUM(reserved) FILTER (WHERE charged IS NULL),0) AS held
      FROM pdc_astra_calls WHERE ${today}
    ), own AS (
      SELECT COALESCE(SUM(charged),0) AS meeting,
        COALESCE(SUM(reserved) FILTER (WHERE charged IS NULL),0) AS meetingHeld,
        COUNT(input_tokens) AS calls, COALESCE(SUM(input_tokens),0) AS inputTokens,
        COALESCE(SUM(output_tokens),0) AS outputTokens, COALESCE(SUM(cached_tokens),0) AS cachedTokens
      FROM pdc_astra_calls WHERE meeting_id = ?1 AND ?1 <> ''
    ) SELECT * FROM daily CROSS JOIN own`).bind(key).first();
    if (!row || ![row.spent, row.held, row.resetAt].every(Number.isSafeInteger)) throw astraError('ASTRA_UNAVAILABLE');
    const available = Math.max(0, budget - row.spent - row.held);
    return {
      meetingId, calls: row.calls, inputTokens: row.inputTokens,
      cachedTokens: row.cachedTokens, outputTokens: row.outputTokens,
      budgetUsd: budget / perDollar, meetingUsd: row.meeting / perDollar,
      spentUsd: row.spent / perDollar, heldUsd: row.held / perDollar,
      meetingHeldUsd: row.meetingHeld / perDollar,
      remainingUsd: available / perDollar, resetAt: row.resetAt, limitReached: available <= minimumReservation,
    };
  }
  return { checkCapacity, reserve, summary };
}
