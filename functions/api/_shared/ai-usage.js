import { requesterKey } from './rate-limit.js';

const policies = {
  pdc: { burst: 40, perCaller: 2, concurrent: 8, daily: 300, leaseSeconds: 90 },
  speakingToken: { burst: 10, perCaller: 4, concurrent: 24, daily: 120, leaseSeconds: 31 * 60 },
  speakingSummary: { burst: 10, perCaller: 2, concurrent: 8, daily: 180, leaseSeconds: 60 },
};
const dailyTotal = 500;
const burstSeconds = 10 * 60;

const setup = `CREATE TABLE IF NOT EXISTS gemini_usage (
  id TEXT PRIMARY KEY, operation TEXT NOT NULL, requester TEXT NOT NULL,
  started_at INTEGER NOT NULL, lease_until INTEGER NOT NULL
)`;

// D1 serializes these writes. The count checks and insertion share one statement,
// so concurrent callers cannot all claim the last slot.
const reserve = `INSERT INTO gemini_usage (id, operation, requester, started_at, lease_until)
  SELECT ?1, ?2, ?3, ?4, ?5
  WHERE (SELECT COUNT(*) FROM gemini_usage WHERE started_at >= ?6) < ?7
    AND (SELECT COUNT(*) FROM gemini_usage WHERE operation = ?2 AND started_at >= ?6) < ?8
    AND (SELECT COUNT(*) FROM gemini_usage WHERE operation = ?2 AND requester = ?3 AND started_at > ?9) < ?10
    AND (SELECT COUNT(*) FROM gemini_usage WHERE operation = ?2 AND lease_until > ?4) < ?11
    AND (SELECT COUNT(*) FROM gemini_usage WHERE operation = ?2 AND requester = ?3 AND lease_until > ?4) < ?12
  RETURNING id`;

export async function acquireAiCall(database, operation, requester) {
  const policy = policies[operation];
  if (!policy || !requester || typeof database?.batch !== 'function') return { status: 503 };
  const now = Math.floor(Date.now() / 1000);
  const dayStart = Math.floor(now / 86400) * 86400;
  const id = crypto.randomUUID();
  try {
    const result = await database.batch([
      database.prepare(setup),
      database.prepare('DELETE FROM gemini_usage WHERE started_at <= ? AND started_at < ? AND lease_until <= ?')
        .bind(now - burstSeconds, dayStart, now),
      database.prepare(reserve).bind(
        id, operation, requester, now, now + policy.leaseSeconds, dayStart, dailyTotal,
        policy.daily, now - burstSeconds, policy.burst, policy.concurrent, policy.perCaller,
      ),
    ]);
    if (result?.length !== 3 || result.some(row => row?.success !== true) || !Array.isArray(result[2].results)) return { status: 503 };
    if (result[2].results.length === 0) return { status: 429, headers: { 'Retry-After': '60' } };
    if (result[2].results[0]?.id !== id) return { status: 503 };
    return {
      status: 200,
      async release() {
        try {
          await database.prepare('UPDATE gemini_usage SET lease_until = 0 WHERE id = ?').bind(id).run();
        } catch {
          // A failed release keeps the slot reserved until its deadline.
        }
      },
    };
  } catch {
    return { status: 503 };
  }
}

export async function admitAiRequest(env, operation, request) {
  return acquireAiCall(env.MAPKAI_DB, operation, await requesterKey(request));
}

export { policies, dailyTotal };
