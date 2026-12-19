import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { acquireAiCall, policies } from '../functions/api/_shared/ai-usage.js';
import { COST_GUARD_KEY, COST_GUARD_LIMITS as limits, COST_GUARD_SCHEMA_SQL } from '../functions/_shared/cost-guard.js';
import { collectUsage } from '../tools/security-maintenance/usage.mjs';

const now = Date.parse('2026-12-19T13:00:00Z');
const day = '2026-12-19';
const cycle = '2026-12-07';

async function fixture(t) {
  const ai = sqliteBinding(), media = sqliteBinding();
  const env = { MAPKAI_DB: ai, CLOUDFLARE_COST_DB: media };
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected request'); });
  t.after(() => {
    ai.sqlite.close();
    media.sqlite.close();
    assert.equal(network.mock.callCount(), 0);
  });
  assert.equal((await acquireAiCall(ai, 'pdc', 'fixture')).status, 200);
  ai.sqlite.exec('DELETE FROM gemini_usage');
  media.sqlite.exec(COST_GUARD_SCHEMA_SQL);
  media.sqlite.prepare('INSERT INTO cloudflare_cost_guard VALUES (?, ?, 0, 0, 0, ?, ?)')
    .run(COST_GUARD_KEY, cycle, limits.initialStorageBytes, now);
  let serial = 0;
  const add = (operation, count, time = now - 3600000) => {
    const insert = ai.sqlite.prepare('INSERT INTO gemini_usage VALUES (?, ?, ?, ?, 0)');
    for (let i = 0; i < count; i++) insert.run(String(++serial), operation, 'private', Math.floor(time / 1000));
  };
  return { env, add, ai: ai.sqlite, media: media.sqlite };
}

test('below threshold and a not-yet-created AI table stay quiet without writing anything', async t => {
  const { env, ai, add, media } = await fixture(t);
  add('pdc', 239);
  media.exec('UPDATE cloudflare_cost_guard SET class_a_used = 79999');
  ai.exec('PRAGMA query_only=ON');
  media.exec('PRAGMA query_only=ON');
  assert.deepEqual(await collectUsage(env, now), []);
  ai.exec('PRAGMA query_only=OFF; DROP TABLE gemini_usage; PRAGMA query_only=ON');
  assert.deepEqual(await collectUsage(env, now), []);
});

test('daily AI thresholds take priority over a spike, with a separate shared limit', async t => {
  const { env, add } = await fixture(t);
  add('pdc', 240, now);
  add('speakingToken', 120);
  add('speakingSummary', 40);
  assert.deepEqual(await collectUsage(env, now), [
    { metric: 'ai_pdc', level: 80, period: day, percent: 80 },
    { metric: 'ai_speaking_token', level: 100, period: day, percent: 100 },
    { metric: 'ai_total', level: 80, period: day, percent: 80 },
  ]);
  add('pdc', 45);
  add('speakingSummary', 55);
  const alerts = await collectUsage(env, now);
  assert.deepEqual(alerts[0], { metric: 'ai_pdc', level: 95, period: day, percent: 95 });
  assert.deepEqual(alerts.at(-1), { metric: 'ai_total', level: 100, period: day, percent: 100 });
});

test('ten-minute spikes can cross UTC midnight but yesterday’s daily usage does not carry forward', async t => {
  const { env, add } = await fixture(t);
  const midnight = Date.parse('2026-12-20T00:00:00Z');
  add('pdc', policies.pdc.daily, midnight - 600000);
  add('speakingSummary', 35, midnight - 599000);
  add('speakingSummary', 1, midnight);
  add('speakingToken', 100, midnight + 1000);
  assert.deepEqual(await collectUsage(env, midnight), [
    { metric: 'ai_speaking_summary', level: 20, period: '2026-12-20', percent: 20 },
  ]);
});

test('a shared spike can be spread across individually quiet operations', async t => {
  const { env, add } = await fixture(t);
  add('pdc', 50, now);
  add('speakingToken', 20, now);
  add('speakingSummary', 30, now);
  assert.deepEqual(await collectUsage(env, now), [
    { metric: 'ai_total', level: 20, period: day, percent: 20 },
  ]);
});

test('R2 counters roll over lazily on day 7 UTC, storage alerts follow the new cycle', async t => {
  const { env, media } = await fixture(t);
  media.prepare(`UPDATE cloudflare_cost_guard SET class_a_used=?, class_b_used=?,
    upload_bytes_used=?, storage_bytes_reserved=?`)
    .run(limits.classA, 0.95 * limits.classB, Math.ceil(0.8 * limits.uploadBytes), Math.ceil(0.976 * limits.storageBytes));
  const rollover = Date.parse('2027-01-07T00:00:00Z');
  assert.deepEqual(await collectUsage(env, rollover - 1), [
    { metric: 'r2_class_a', level: 100, period: cycle, percent: 100 },
    { metric: 'r2_class_b', level: 95, period: cycle, percent: 95 },
    { metric: 'r2_upload', level: 80, period: cycle, percent: 80 },
    { metric: 'r2_storage', level: 95, period: cycle, percent: 97 },
  ]);
  assert.deepEqual(await collectUsage(env, rollover), [
    { metric: 'r2_storage', level: 95, period: '2027-01-07', percent: 97 },
  ]);
});

test('query errors stay private and leave the other ledger’s alerts intact', async t => {
  const { env, add, media } = await fixture(t);
  const aiError = { metric: 'ai_unavailable', level: 100, period: day, percent: 0 };
  const mediaError = { metric: 'media_unavailable', level: 100, period: day, percent: 0 };
  const broken = { prepare() { throw new Error('private: no such table: gemini_usage_other'); } };
  media.exec('UPDATE cloudflare_cost_guard SET class_a_used = 94001');
  assert.deepEqual(await collectUsage({ ...env, MAPKAI_DB: broken }, now), [
    aiError, { metric: 'r2_class_a', level: 80, period: cycle, percent: 94 },
  ]);
  add('speakingToken', 25, now);
  media.exec('DELETE FROM cloudflare_cost_guard');
  assert.deepEqual(await collectUsage(env, now), [
    { metric: 'ai_speaking_token', level: 20, period: day, percent: 20 }, mediaError,
  ]);
  assert.deepEqual(await collectUsage({}, now), [aiError, mediaError]);
});

test('unknown operations and a future billing cycle report only the fixed unavailable metrics', async t => {
  const { env, add, media } = await fixture(t);
  add('private', 1);
  media.exec("UPDATE cloudflare_cost_guard SET cycle_start = '2027-01-07'");
  assert.deepEqual(await collectUsage(env, now), [
    { metric: 'ai_unavailable', level: 100, period: day, percent: 0 },
    { metric: 'media_unavailable', level: 100, period: day, percent: 0 },
  ]);
});
