const sessionSeconds = 8 * 60 * 60;
const pendingSeconds = 5 * 60;
const encoder = new TextEncoder();
const writeFailures = new Set([
  'music_publish_failed', 'review_failed', 'message_update_failed', 'passes_failed', 'passes_partial',
]);
const eventNames = new Set([
  'login_failed', 'login_limited', 'login_pending', 'login_success', 'access_denied',
  'logout', 'logout_all', 'upload', 'review', 'messages', 'passes',
  'music_published', 'review_accepted', 'review_regenerate', 'message_updated', 'message_archived', 'passes_issued',
  ...writeFailures,
]);

const schema = `CREATE TABLE IF NOT EXISTS founder_sessions (
  digest TEXT NOT NULL PRIMARY KEY,
  stage TEXT NOT NULL CHECK (stage IN ('pending', 'claimed', 'active')),
  scope TEXT CHECK (scope IN ('music', 'review')),
  expires_at INTEGER NOT NULL
)`;

// A claimed row remains revocable until the same callback promotes it. This map
// holds only an in-flight request's digest, never the browser token or a user ID.
const claims = new WeakMap();
const nowSeconds = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

export function getFounderAccessCode(env) {
  return typeof env?.MAPKAI_FOUNDER_ACCESS_CODE === 'string' ? env.MAPKAI_FOUNDER_ACCESS_CODE.trim() : '';
}

function cookieName(request, pending) {
  const url = new URL(request.url);
  const name = pending ? 'mapkai_founder_pending' : 'mapkai_founder';
  if (url.protocol === 'https:') return '__Host-' + name;
  if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return name;
  throw new Error('Secure origin required');
}

function cookie(request, pending, value, age) {
  const name = cookieName(request, pending);
  const secure = name.startsWith('__Host-') ? '; Secure' : '';
  return `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`;
}

export const clearFounderCookie = request => cookie(request, false, '', 0);
export const clearPendingFounderCookie = request => cookie(request, true, '', 0);

function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  if (origin === null) return request.method === 'GET' || request.method === 'HEAD';
  return origin === new URL(request.url).origin;
}

// A token's full 256 bits come from Web Crypto. Including the current credentials
// and origin in its lookup digest invalidates sessions on rotation without
// storing a password verifier or using the access code as a signing key.
async function digest(env, request, pending, token) {
  const code = getFounderAccessCode(env);
  if (!code || !env?.MAPKAI_DB || !/^[a-f0-9]{64}$/.test(token)) return null;
  const input = JSON.stringify([cookieName(request, pending), new URL(request.url).origin, token, code,
    env.MAPKAI_FOUNDER_ACCESS_ISSUER || '', env.MAPKAI_FOUNDER_ACCESS_AUD || '', env.MAPKAI_FOUNDER_ACCESS_EMAIL || '']);
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(input))));
}

async function fromCookie(request, env, pending) {
  const prefix = cookieName(request, pending) + '=';
  const matches = (request.headers.get('Cookie') || '').split(';').map(value => value.trim())
    .filter(value => value.startsWith(prefix));
  return matches.length === 1 ? digest(env, request, pending, matches[0].slice(prefix.length)) : null;
}

export async function createPendingFounderCookie(env, request, scope) {
  try {
    if (request.method !== 'POST' || !sameOrigin(request) || (scope !== 'music' && scope !== 'review')) return '';
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const key = await digest(env, request, true, token);
    if (!key) return '';
    const now = nowSeconds();
    const db = env.MAPKAI_DB;
    const results = await db.batch([
      db.prepare(schema),
      db.prepare('DELETE FROM founder_sessions WHERE expires_at <= ?').bind(now),
      db.prepare(`INSERT INTO founder_sessions (digest, stage, scope, expires_at)
        VALUES (?, 'pending', ?, ?) RETURNING digest`).bind(key, scope, now + pendingSeconds),
    ]);
    if (results?.length !== 3 || results.some(result => result?.success !== true)
      || results[2].results?.[0]?.digest !== key) return '';
    return cookie(request, true, token, pendingSeconds);
  } catch {
    return '';
  }
}

export async function consumePendingFounder(request, env) {
  try {
    // A top-level GET returning from Cloudflare Access may be cross-site.
    // The caller verifies the Access identity before issuing a full session.
    if (request.method !== 'GET') return null;
    const key = await fromCookie(request, env, true);
    if (!key) return null;
    const row = await env.MAPKAI_DB.prepare(`UPDATE founder_sessions SET stage = 'claimed'
      WHERE digest = ? AND stage = 'pending' AND expires_at > ? RETURNING scope`)
      .bind(key, nowSeconds()).first();
    if (row?.scope !== 'music' && row?.scope !== 'review') return null;
    claims.set(request, key);
    return row.scope;
  } catch {
    return null;
  }
}

export async function createFounderAccessCookie(env, request) {
  try {
    const claim = claims.get(request);
    if (!claim || claim !== await fromCookie(request, env, true)) return '';
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const key = await digest(env, request, false, token);
    if (!key) return '';
    const now = nowSeconds();
    const row = await env.MAPKAI_DB.prepare(`UPDATE founder_sessions SET digest = ?, stage = 'active', scope = NULL, expires_at = ?
      WHERE digest = ? AND stage = 'claimed' AND expires_at > ? RETURNING digest`)
      .bind(key, now + sessionSeconds, claim, now).first();
    return row?.digest === key ? cookie(request, false, token, sessionSeconds) : '';
  } catch {
    return '';
  }
}

export async function hasValidFounderAccessCookie(request, env) {
  try {
    if (!sameOrigin(request)) return false;
    const key = await fromCookie(request, env, false);
    if (!key) return false;
    const now = nowSeconds();
    const row = await env.MAPKAI_DB.prepare(`SELECT digest, expires_at FROM founder_sessions
      WHERE digest = ? AND stage = 'active' AND expires_at > ?`).bind(key, now).first();
    return row?.digest === key && Number.isSafeInteger(row.expires_at)
      && row.expires_at > now && row.expires_at <= now + sessionSeconds;
  } catch {
    return false;
  }
}

export async function revokeFounderSessions(request, env, all = false) {
  try {
    if (!['POST', 'DELETE'].includes(request.method) || !sameOrigin(request)) return false;
    const active = await fromCookie(request, env, false);
    if (!active) return false;
    const pending = await fromCookie(request, env, true);
    const now = nowSeconds();
    // Authorize and revoke in one statement, including pending and claimed rows.
    const row = await env.MAPKAI_DB.prepare(`DELETE FROM founder_sessions
      WHERE EXISTS (SELECT 1 FROM founder_sessions WHERE digest = ? AND stage = 'active' AND expires_at > ? AND expires_at <= ?)
        AND (? = 1 OR digest IN (?, ?)) RETURNING 1 AS revoked`)
      .bind(active, now, now + sessionSeconds, all === true ? 1 : 0, active, pending).first();
    return row?.revoked === 1;
  } catch {
    return false;
  }
}

export async function recordFounderEvent(env, event) {
  if (!eventNames.has(event)) return false;
  try {
    const db = env.MAPKAI_DB;
    const now = nowSeconds();
    // Collapse retries of the same administrative storage failure. The check
    // and insert are atomic, including when two requests fail concurrently.
    const insert = writeFailures.has(event)
      ? db.prepare(`INSERT INTO founder_events (event, occurred_at)
          SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM founder_events WHERE event = ? AND occurred_at > ?)`)
        .bind(event, now, event, now - 60)
      : db.prepare('INSERT INTO founder_events (event, occurred_at) VALUES (?, ?)').bind(event, now);
    // Bound the audit trail to the most recent 1,000 events within 30 days.
    const results = await db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS founder_events (event TEXT NOT NULL, occurred_at INTEGER NOT NULL)'),
      insert,
      db.prepare(`DELETE FROM founder_events WHERE occurred_at <= ?
        OR rowid <= (SELECT rowid FROM founder_events ORDER BY rowid DESC LIMIT 1 OFFSET 1000)`)
        .bind(now - 30 * 86400),
    ]);
    return results?.length === 3 && results.every(result => result?.success === true);
  } catch {
    return false;
  }
}
