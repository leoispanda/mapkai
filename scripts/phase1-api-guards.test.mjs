import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { acquireAiCall } from '../functions/api/_shared/ai-usage.js';
import { onRequest as pdc } from '../functions/api/pdc/astra.js';
import { onRequest as pass } from '../functions/api/pdc/validate-pass.js';
import { onRequest as music } from '../functions/api/music/auth.js';
import { onRequest as session } from '../functions/api/speaking/session.js';
import { onRequest as summary } from '../functions/api/speaking/summary.js';

const origin = 'https://example.invalid';
const fixture = {
  GEMINI_API_KEY: 'synthetic-only', MAPKAI_FOUNDER_ACCESS_CODE: 'test-founder-code',
  openai_free_credit_key: 'sk-synthetic-' + crypto.randomUUID(),
};
const post = (path, body = {}, headers = {}) => new Request(origin + path, {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...headers },
  body: JSON.stringify(body),
});
const pdcBody = { user_question: 'Should I take the pilot project?' };
const pdcRequest = (origin = 'https://www.mapkai.com') => new Request('https://www.mapkai.com/api/pdc/astra', {
  method: 'POST', body: JSON.stringify(pdcBody),
  headers: {
    Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1',
    'X-PDC-Meeting-ID': crypto.randomUUID(), 'X-PDC-Receipt-ID': crypto.randomUUID(),
    'X-PDC-Request-ID': crypto.randomUUID(),
  },
});
const summaryBody = { language: 'en', turns: [{ source: 'user', text: 'I would like to compare two approaches carefully.' }] };

function useDatabase(t) {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  return db;
}

test('Founder sign-ins share an attempt budget and stop when protection is unavailable', async t => {
  const db = useDatabase(t);
  const env = { ...fixture, MAPKAI_DB: db,
    MAPKAI_FOUNDER_ACCESS_AUD: 'a'.repeat(64), MAPKAI_FOUNDER_ACCESS_ISSUER: 'https://test.cloudflareaccess.com',
    MAPKAI_FOUNDER_ACCESS_EMAIL: 'owner@example.invalid' };
  const musicLogin = (code, headers) => music({ request: post('/api/music/auth', { code }, headers), env });
  const pdcLogin = (code, headers) => pass({ request: post('/api/pdc/validate-pass', { pass: code }, headers), env });
  assert.equal((await pdcLogin('x', { Origin: 'https://other.invalid' })).status, 403);
  assert.equal((await pdcLogin('x'.repeat(4097))).status, 413);
  for (let i = 0; i < 4; i++) assert.equal((await musicLogin('incorrect')).status, 401);
  assert.equal((await pdcLogin('incorrect')).status, 200);
  const denied = await pdcLogin(fixture.MAPKAI_FOUNDER_ACCESS_CODE);
  assert.equal(denied.status, 429);
  assert.ok(Number(denied.headers.get('Retry-After')) > 0);
  assert.equal(denied.headers.has('Set-Cookie'), false);
  assert.equal((await musicLogin(fixture.MAPKAI_FOUNDER_ACCESS_CODE)).status, 429);
  const valid = await pdcLogin(fixture.MAPKAI_FOUNDER_ACCESS_CODE, { 'CF-Connecting-IP': '192.0.2.2' });
  assert.equal(valid.status, 200);
  assert.deepEqual(await valid.json(), { requiresVerification: true });
  assert.match(valid.headers.get('Set-Cookie'), /^__Host-mapkai_founder_pending=.*HttpOnly; SameSite=Lax; Secure/);
  const noDb = await pass({ request: post('/api/pdc/validate-pass', { pass: fixture.MAPKAI_FOUNDER_ACCESS_CODE }), env: fixture });
  assert.equal(noDb.status, 503);
  assert.equal(noDb.headers.has('Set-Cookie'), false);
});

test('paid endpoints stop before the provider when client origin or database validation fails', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', () => { throw new Error('must not fetch'); });
  t.mock.method(console, 'warn', () => {});
  const broken = { async batch() { throw new Error('DB unavailable'); }, prepare() { return { bind() { return {}; } }; } };
  for (const [handler, request] of [
    [pdc, pdcRequest],
    [session, (Origin = origin) => post('/api/speaking/session', {}, { Origin })],
    [summary, (Origin = origin) => post('/api/speaking/summary', summaryBody, { Origin })],
  ]) {
    assert.equal((await handler({ request: request('https://other.invalid'), env: fixture })).status, 403);
    assert.equal((await handler({ request: request(), env: fixture })).status, 503);
    assert.equal((await handler({ request: request(), env: { ...fixture, MAPKAI_DB: broken } })).status, 503);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('admission limits concurrency and counts every call across operations', async t => {
  const db = useDatabase(t);
  const leases = await Promise.all(Array.from({ length: 10 }, (_, n) => acquireAiCall(db, 'pdc', 'caller-' + n)));
  assert.equal(leases.filter(lease => lease.status === 200).length, 8);
  assert.equal(leases.filter(lease => lease.status === 429).length, 2);
  await leases[0].release();
  assert.equal((await acquireAiCall(db, 'pdc', 'new-caller')).status, 200);
  const now = Math.floor(Date.now() / 1000);
  const insert = db.sqlite.prepare('INSERT INTO gemini_usage VALUES (?, ?, ?, ?, 0)');
  for (let i = 9; i < 500; i++) insert.run('sample-' + i, 'pdc', 'sample', now);
  assert.equal((await acquireAiCall(db, 'speakingSummary', 'new-caller')).status, 429);
});

test('PDC records the repair request separately and releases both slots', async t => {
  const db = useDatabase(t);
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({
    status: 'completed', output_text: 'malformed-json', usage: { input_tokens: 1250, output_tokens: 500 },
  }));
  t.mock.method(console, 'warn', () => {});
  const resp = await pdc({ request: pdcRequest(), env: { ...fixture, MAPKAI_DB: db } });
  assert.equal(resp.status, 502);
  assert.equal(upstream.mock.callCount(), 2);
  assert.equal((await resp.json()).billing.calls, 2);
  assert.deepEqual(db.sqlite.prepare("SELECT COUNT(*) AS used FROM gemini_usage WHERE operation = 'pdc' AND lease_until = 0").get().used, 2);
});

test('Speaking retains successfully issued voice slots only until token expiry', async t => {
  const db = useDatabase(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ name: 'auth_tokens/synthetic' }));
  const send = () => session({ request: post('/api/speaking/session'), env: { ...fixture, MAPKAI_DB: db } });
  for (let i = 0; i < 4; i++) assert.equal((await send()).status, 200);
  const busy = await send();
  assert.equal(busy.status, 429);
  assert.ok(busy.headers.has('Retry-After'));
  db.sqlite.exec('UPDATE gemini_usage SET lease_until = 0');
  assert.equal((await send()).status, 200);
});

test('Speaking summaries keep normal results and local short-transcript advice', async t => {
  const db = useDatabase(t);
  const assessment = { assessment: 'Clear opening', evidence: ['compare two approaches'], suggestions: ['Give one example.'] };
  const result = { overview: 'Brief explanation', topics: ['Comparison'], communication: assessment, depth: assessment, nextSteps: [] };
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(result) }] } }],
  }));
  const short = await summary({
    request: post('/api/speaking/summary', { language: 'en', turns: [{ source: 'user', text: 'Hello.' }] }),
    env: fixture,
  });
  assert.equal(short.status, 200);
  assert.equal(upstream.mock.callCount(), 0);
  const full = await summary({ request: post('/api/speaking/summary', summaryBody), env: { ...fixture, MAPKAI_DB: db } });
  assert.equal(full.status, 200);
  assert.deepEqual((await full.json()).summary, result);
  assert.equal(db.sqlite.prepare("SELECT lease_until FROM gemini_usage WHERE operation = 'speakingSummary'").get().lease_until, 0);
});

test('the per-caller window still applies across UTC midnight', async t => {
  const db = useDatabase(t);
  const midnight = Date.UTC(2026, 11, 12);
  const time = t.mock.method(Date, 'now', () => midnight - 60_000);
  for (let i = 0; i < 10; i++) await (await acquireAiCall(db, 'speakingSummary', 'caller')).release();
  time.mock.mockImplementation(() => midnight + 60_000);
  assert.equal((await acquireAiCall(db, 'speakingSummary', 'caller')).status, 429);
  time.mock.mockImplementation(() => midnight + 11 * 60_000);
  assert.equal((await acquireAiCall(db, 'speakingSummary', 'caller')).status, 200);
});
