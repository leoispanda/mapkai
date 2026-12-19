import { runRetention } from '../../functions/_shared/retention.js';
import { collectUsage } from './usage.mjs';

const labels = new Map(Object.entries({
  ai_total: 'AI calls across the site',
  ai_pdc: 'Astra PDC calls',
  ai_speaking_token: 'Speaking tokens',
  ai_speaking_summary: 'Speaking reviews',
  r2_class_a: 'Shared R2 Class A operations',
  r2_class_b: 'Shared R2 Class B operations',
  r2_upload: 'Shared R2 upload allowance',
  r2_storage: 'Shared R2 cumulative storage reservation',
  ai_unavailable: 'AI usage check failed',
  media_unavailable: 'Shared media usage check failed',
  audit_unavailable: 'Admin event check failed',
  retention_failed: 'Expired record cleanup failed',
  auth_failures: 'Five or more failed or denied admin sign-ins within 15 minutes',
  admin_failures: 'Repeated admin write failures within 15 minutes',
}));

function issue(metric, day) {
  return { metric, period: day, level: 100, percent: 0 };
}

async function auditSignals(db, now, day) {
  try {
    const row = await db.prepare(`SELECT
      COUNT(CASE WHEN event IN ('login_failed','access_denied') THEN 1 END) AS denied,
      COUNT(CASE WHEN event IN ('music_publish_failed','review_failed','message_update_failed',
        'passes_failed','passes_partial') THEN 1 END) AS failed
      FROM founder_events WHERE occurred_at > ? AND occurred_at <= ?`).bind(now - 900, now).first();
    if (!Number.isSafeInteger(row?.denied) || !Number.isSafeInteger(row?.failed)) throw new Error();
    const alerts = [];
    if (row.denied >= 5) alerts.push(issue('auth_failures', day));
    if (row.failed >= 2) alerts.push(issue('admin_failures', day));
    return alerts;
  } catch (error) {
    // Created on the first owner login attempt.
    if (/\bno such table: (?:main\.)?founder_events(?:$|:)/i.test(error?.message)) return [];
    return [issue('audit_unavailable', day)];
  }
}

// One row per fixed metric. The high-water mark prevents repeated notifications,
// including a lower warning after an escalation. Pending rows survive a mail outage.
const schema = `CREATE TABLE IF NOT EXISTS security_notice_state (
  metric TEXT PRIMARY KEY, period TEXT NOT NULL, level INTEGER NOT NULL,
  percent INTEGER NOT NULL, retry_at INTEGER NOT NULL, delivered INTEGER NOT NULL
)`;
const queue = `INSERT INTO security_notice_state (metric, period, level, percent, retry_at, delivered)
  VALUES (?1, ?2, ?3, ?4, 0, 0)
  ON CONFLICT(metric) DO UPDATE SET period=excluded.period, level=excluded.level,
    percent=excluded.percent, retry_at=0, delivered=0
  WHERE period < excluded.period OR (period=excluded.period AND level < excluded.level)`;
const reserve = `UPDATE security_notice_state SET retry_at = ? WHERE delivered=0 AND retry_at <= ?
  RETURNING metric, period, level, percent`;

function noticeLine({metric, period, level, percent}) {
  if (!labels.has(metric) || !/^\d{4}-\d{2}-\d{2}$/.test(period)
    || ![20, 80, 95, 100].includes(level) || !Number.isSafeInteger(percent) || percent < 0) {
    throw new Error('Invalid notice');
  }
  const value = !percent ? '' : ' at ' + percent + '%' + (level === 20 ? ' of daily allowance in ten minutes' : ' of allowance');
  return '- ' + labels.get(metric) + value + ' (period starting ' + period + ' UTC)';
}

async function dispatch(db, alerts, now, notify) {
  const write = [db.prepare(schema), ...alerts.map(a =>
    db.prepare(queue).bind(a.metric, a.period, a.level, a.percent))];
  const result = await db.batch([...write, db.prepare(reserve).bind(now + 1800, now)]);
  const rows = result?.at(-1)?.results;
  if (result?.length !== write.length + 1 || result.some(r => !r.success) || !Array.isArray(rows)) {
    throw new Error('Notice queue unavailable');
  }
  if (!rows.length) return 0;
  const body = [
    'MapKAI operations alert', '', ...rows.map(noticeLine), '',
    'Usage shows reservations, not the amount billed. R2 allowances are shared.',
    'Review Cloudflare billing and Worker logs. For AI alerts, check OpenAI usage for PDC and Gemini usage for Speaking Studio.',
    'This monitor does not change any quota.',
  ].join('\r\n');
  await notify(body);
  const receipts = await db.batch(rows.map(r => db.prepare(`UPDATE security_notice_state
    SET delivered=1, retry_at=0 WHERE metric=? AND period=? AND level=? AND retry_at=?`)
    .bind(r.metric, r.period, r.level, now + 1800)));
  if (receipts?.length !== rows.length || receipts.some(r => !r.success)) throw new Error('Receipt failed');
  return rows.length;
}

export async function maintain(env, nowMs, notify) {
  const now = Math.floor(nowMs / 1000);
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const db = env.MAPKAI_DB;
  const [usage, audit] = await Promise.all([collectUsage(env, nowMs), auditSignals(db, now, day)]);
  const alerts = [...usage, ...audit];
  let removed = null;
  try {
    // Small batches keep the per-invocation work bounded even on the first run.
    removed = (await runRetention(db, nowMs, { batchSize: 100 })).counts;
  } catch {
    alerts.push(issue('retention_failed', day));
  }
  const signals = alerts.map(a => a.metric);
  try {
    const delivered = await dispatch(db, alerts, now, notify);
    return { signals, removed, delivered };
  } catch {
    // No provider exceptions, SQL or identifying details in Worker logs.
    throw new Error('MapKAI notice processing failed');
  }
}
