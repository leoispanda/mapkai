export function getClientIp(request) {
  const forwarded = request.headers.get("CF-Connecting-IP")
    || request.headers.get("X-Forwarded-For")
    || "";
  return String(forwarded).split(",")[0].trim() || "unknown";
}

export async function requesterKey(request) {
  const address = request.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function isSameOrigin(request) {
  return request.headers.get('Origin') === new URL(request.url).origin
    && request.headers.get('Sec-Fetch-Site') !== 'cross-site';
}

export async function checkFounderAttempts(database, request) {
  try {
    return await checkRateLimit(database, `founder-auth:${await requesterKey(request)}`, {
      limit: 5, windowSeconds: 15 * 60, required: true,
    });
  } catch {
    return { ok: false, unavailable: true };
  }
}

export async function checkRateLimit(database, key, { limit, windowSeconds, required = false }) {
  if (!database || !key || !limit || !windowSeconds) {
    return required ? { ok: false, unavailable: true } : { ok: true, skipped: true };
  }
  await database.prepare(
    `CREATE TABLE IF NOT EXISTS rate_limits (
      rate_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    )`,
  ).run();
  await database.prepare(
    `CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at)`,
  ).run();

  const now = Math.floor(Date.now() / 1000);
  const resetAt = now + windowSeconds;
  const safeKey = String(key).slice(0, 180);
  const row = await database.prepare(
    `INSERT INTO rate_limits (rate_key, count, reset_at)
     VALUES (?, 1, ?)
     ON CONFLICT(rate_key) DO UPDATE SET
       count = CASE
         WHEN rate_limits.reset_at <= ? THEN 1
         ELSE rate_limits.count + 1
       END,
       reset_at = CASE
         WHEN rate_limits.reset_at <= ? THEN excluded.reset_at
         ELSE rate_limits.reset_at
       END
     RETURNING count, reset_at`,
  ).bind(safeKey, resetAt, now, now).first();
  if (required && (!Number.isSafeInteger(row?.count) || row.count < 1 ||
    !Number.isSafeInteger(row?.reset_at) || row.reset_at <= now)) {
    return { ok: false, unavailable: true };
  }
  const count = Number(row?.count || 1);
  const activeResetAt = Number(row?.reset_at || resetAt);
  if (count > limit) {
    return { ok: false, retryAfter: Math.max(1, activeResetAt - now) };
  }
  return { ok: true, remaining: Math.max(0, limit - count) };
}
