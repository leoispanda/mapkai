import { dailyTotal, policies } from '../../functions/api/_shared/ai-usage.js';
import { billingCycleStart, COST_GUARD_KEY, COST_GUARD_LIMITS as limits } from '../../functions/_shared/cost-guard.js';

const aiMetrics = new Map([
  ['pdc', 'ai_pdc'],
  ['speakingToken', 'ai_speaking_token'],
  ['speakingSummary', 'ai_speaking_summary'],
]);

function checkCount(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid usage count');
}

function checkUsage(alerts, metric, period, limit, used, recent = 0) {
  checkCount(used);
  checkCount(recent);
  const percent = Math.floor(100 * used / limit);
  const level = [100, 95, 80].find(threshold => percent >= threshold);
  if (level) alerts.push({ metric, level, period, percent });
  else if (recent * 100 >= 20 * limit) {
    alerts.push({ metric, level: 20, period, percent: Math.floor(100 * recent / limit) });
  }
}

async function aiUsage(db, nowMs, period) {
  const now = Math.floor(nowMs / 1000);
  const day = Math.floor(now / 86400) * 86400;
  // Count admissions, including retry calls. Keep the ten-minute window across UTC midnight.
  let result;
  try {
    result = await db.prepare(`SELECT operation,
        SUM(started_at >= ?) AS today, SUM(started_at > ?) AS recent
      FROM gemini_usage WHERE started_at <= ? GROUP BY operation ORDER BY operation`)
      .bind(day, now - 600, now).all();
  } catch (error) {
    // The admission code creates this table on first use.
    if (/\bno such table: (?:main\.)?gemini_usage(?:$|:)/i.test(error?.message)) return [];
    throw error;
  }
  if (!result?.success || !Array.isArray(result.results)) throw new Error('Missing AI usage');
  const alerts = [];
  let total = 0, recent = 0;
  for (const row of result.results) {
    const metric = aiMetrics.get(row.operation);
    if (!metric) throw new Error('Unknown AI operation');
    checkUsage(alerts, metric, period, policies[row.operation].daily, row.today, row.recent);
    total += row.today;
    recent += row.recent;
  }
  checkUsage(alerts, 'ai_total', period, dailyTotal, total, recent);
  return alerts;
}

async function mediaUsage(db, nowMs) {
  const period = billingCycleStart(nowMs);
  const row = await db.prepare(`SELECT cycle_start, class_a_used, class_b_used, upload_bytes_used,
      storage_bytes_reserved, updated_at FROM cloudflare_cost_guard WHERE guard_key = ?`)
    .bind(COST_GUARD_KEY).first();
  if (!row || row.cycle_start > period || billingCycleStart(Date.parse(row.cycle_start)) !== row.cycle_start ||
      row.storage_bytes_reserved < limits.initialStorageBytes) throw new Error('Invalid media ledger');
  checkCount(row.updated_at);
  const alerts = [];
  // The ledger rolls over lazily at the first R2 operation of a new cycle.
  for (const [metric, limit, value] of [
    ['r2_class_a', limits.classA, row.class_a_used],
    ['r2_class_b', limits.classB, row.class_b_used],
    ['r2_upload', limits.uploadBytes, row.upload_bytes_used],
  ]) {
    if (row.cycle_start === period) checkUsage(alerts, metric, period, limit, value);
    else checkCount(value);
  }
  checkUsage(alerts, 'r2_storage', period, limits.storageBytes, row.storage_bytes_reserved);
  return alerts;
}

export async function collectUsage(env, nowMs = Date.now()) {
  const period = new Date(nowMs).toISOString().slice(0, 10);
  const unavailable = metric => [{ metric, level: 100, period, percent: 0 }];
  const [ai, media] = await Promise.all([
    aiUsage(env.MAPKAI_DB, nowMs, period).catch(() => unavailable('ai_unavailable')),
    mediaUsage(env.CLOUDFLARE_COST_DB, nowMs).catch(() => unavailable('media_unavailable')),
  ]);
  return [...ai, ...media];
}
