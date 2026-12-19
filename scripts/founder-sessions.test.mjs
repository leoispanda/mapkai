import test from 'node:test';
import assert from 'node:assert/strict';
import { issueFounderTestCookie } from './fixtures/founder-session.mjs';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { createFounderAccessCookie, hasFounderApiAccess, hasValidFounderAccessCookie } from '../functions/api/pdc/_shared.js';
import {
  clearFounderCookie, clearPendingFounderCookie, consumePendingFounder, createPendingFounderCookie,
  recordFounderEvent, revokeFounderSessions,
} from '../functions/_shared/founder-sessions.js';

const origin = 'https://owner.example.invalid';
const pair = header => header.split(';')[0];
const request = (cookie = '', method = 'GET', headers = {}) => new Request(origin, {
  method, headers: { Cookie: cookie, ...(method !== 'GET' && { Origin: origin }), ...headers },
});
const activeSession = async env => pair(await issueFounderTestCookie(env, origin));
const pending = async (env, scope) => pair(await createPendingFounderCookie(env, request('', 'POST'), scope));

function fixture(t) {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  return { MAPKAI_DB: db, MAPKAI_FOUNDER_ACCESS_CODE: 'test-credential', MAPKAI_FOUNDER_ACCESS_AUD: 'a'.repeat(64),
    MAPKAI_FOUNDER_ACCESS_ISSUER: 'https://test.cloudflareaccess.com',
    MAPKAI_FOUNDER_ACCESS_EMAIL: 'owner@example.invalid' };
}

test('Founder sessions have random host-only tokens, database digests and an absolute eight-hour expiry', async t => {
  const env = fixture(t);
  const started = Date.UTC(2026, 11, 12);
  const clock = t.mock.method(Date, 'now', () => started);
  const header = await issueFounderTestCookie(env, origin);
  assert.match(header, /^__Host-mapkai_founder=[0-9a-f]{64}; Path=\/; Max-Age=28800; HttpOnly; SameSite=Lax; Secure$/);
  const first = pair(header);
  assert.notEqual(first, await activeSession(env));
  const rows = env.MAPKAI_DB.sqlite.prepare('SELECT * FROM founder_sessions').all();
  assert.equal(rows.length, 2);
  assert.equal(rows.every(row => /^[a-f0-9]{64}$/.test(row.digest) && row.expires_at === started / 1000 + 28800), true);
  assert.equal(JSON.stringify(rows).includes(first.split('=')[1]), false);
  assert.equal(JSON.stringify(rows).includes(env.MAPKAI_FOUNDER_ACCESS_CODE), false);
  assert.equal(await hasFounderApiAccess(request(first), env), false);
  assert.equal(await hasFounderApiAccess(request(first, 'GET', { 'X-MapKAI-Founder': 'true' }), env), true);
  clock.mock.mockImplementation(() => started + 28799000);
  assert.equal(await hasValidFounderAccessCookie(request(first), env), true);
  clock.mock.mockImplementation(() => started + 28800000);
  assert.equal(await hasValidFounderAccessCookie(request(first), env), false);
  assert.equal(await revokeFounderSessions(request(first, 'POST'), env, true), false);
  await activeSession(env);
  assert.equal(env.MAPKAI_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM founder_sessions').get().n, 1);
  assert.match(clearFounderCookie(request()), /^__Host-mapkai_founder=; Path=\/; Max-Age=0; HttpOnly; SameSite=Lax; Secure$/);
});

test('legacy cookies, ambiguous tokens, mismatched origins and rotated credentials never grant access', async t => {
  const env = fixture(t);
  const session = await activeSession(env);
  const post = request(session, 'POST');
  assert.equal(await hasValidFounderAccessCookie(post, env), true);
  for (const invalid of [
    request(), request('mapkai_pdc_founder=123.legacy'), request(session + '; ' + session),
    request(session, 'POST', { Origin: 'https://other.invalid' }), request(session, 'GET', { 'Sec-Fetch-Site': 'same-site' }),
    new Request('https://other.invalid', { headers: { Cookie: session } }),
    new Request(origin, { method: 'POST', headers: { Cookie: session } }),
  ]) assert.equal(await hasValidFounderAccessCookie(invalid, env), false);
  for (const change of [{ MAPKAI_FOUNDER_ACCESS_CODE: '' }, { MAPKAI_FOUNDER_ACCESS_CODE: 'test-rotation' },
    { MAPKAI_FOUNDER_ACCESS_AUD: 'b'.repeat(64) }, { MAPKAI_FOUNDER_ACCESS_ISSUER: 'https://other.invalid' },
    { MAPKAI_FOUNDER_ACCESS_EMAIL: 'another-owner@example.invalid' }]) {
    assert.equal(await hasValidFounderAccessCookie(post, { ...env, ...change }), false);
  }
  assert.equal(await issueFounderTestCookie(env, 'http://owner.example.invalid'), '');
});

test('five-minute pending cookies preserve scope and only one callback can claim and promote each row', async t => {
  const env = fixture(t);
  assert.equal(await pending(env, 'other'), '');
  assert.equal(await createPendingFounderCookie(env, request('', 'POST', { Origin: 'https://other.invalid' }), 'music'), '');
  const header = await createPendingFounderCookie(env, request('', 'POST'), 'music');
  assert.match(header, /^__Host-mapkai_founder_pending=[0-9a-f]{64}; Path=\/; Max-Age=300; HttpOnly; SameSite=Lax; Secure$/);
  const cookie = pair(header);
  assert.equal(await hasValidFounderAccessCookie(request(cookie), env), false);
  assert.equal(await createFounderAccessCookie(env, request()), '');
  assert.equal(await createFounderAccessCookie(env, request(cookie)), '');
  const callbacks = Array.from({ length: 5 }, () => request(cookie, 'GET', { 'Sec-Fetch-Site': 'cross-site' }));
  const scopes = await Promise.all(callbacks.map(callback => consumePendingFounder(callback, env)));
  assert.deepEqual(scopes.filter(Boolean), ['music']);
  const winner = callbacks[scopes.indexOf('music')];
  const full = pair(await createFounderAccessCookie(env, winner));
  assert.equal(await hasValidFounderAccessCookie(request(full), env), true);
  assert.equal(await createFounderAccessCookie(env, winner), '');
  assert.equal(await consumePendingFounder(request(cookie), env), null);
  const review = await pending(env, 'review');
  assert.equal(await consumePendingFounder(request(review), { ...env, MAPKAI_FOUNDER_ACCESS_CODE: 'rotated' }), null);
  assert.equal(await consumePendingFounder(request(review), env), 'review');
  const stale = await pending(env, 'music');
  const start = Date.now();
  t.mock.method(Date, 'now', () => start + 300000);
  assert.equal(await consumePendingFounder(request(stale), env), null);
  assert.match(clearPendingFounderCookie(request()), /^__Host-mapkai_founder_pending=; Path=\/; Max-Age=0;/);
});

test('single logout clears only the current browser and global logout also cancels in-flight claims', async t => {
  const env = fixture(t);
  const [first, second, third] = await Promise.all([activeSession(env), activeSession(env), activeSession(env)]);
  const here = await pending(env, 'music');
  const other = await pending(env, 'review');
  const inflight = request(await pending(env, 'review'));
  assert.equal(await consumePendingFounder(inflight, env), 'review');
  assert.equal(await revokeFounderSessions(request(first), env, true), false);
  assert.equal(await revokeFounderSessions(request(first, 'POST', { Origin: 'https://other.invalid' }), env, true), false);
  assert.equal(await revokeFounderSessions(request(first + '; ' + here, 'DELETE'), env, false), true);
  assert.equal(await hasValidFounderAccessCookie(request(first), env), false);
  assert.equal(await consumePendingFounder(request(here), env), null);
  assert.equal(await revokeFounderSessions(request(first, 'POST'), env, true), false);
  assert.equal(await hasValidFounderAccessCookie(request(second), env), true);
  assert.equal(await revokeFounderSessions(request(second, 'POST'), env, true), true);
  assert.equal(await hasValidFounderAccessCookie(request(third), env), false);
  assert.equal(await consumePendingFounder(request(other), env), null);
  assert.equal(await createFounderAccessCookie(env, inflight), '');
  assert.equal(env.MAPKAI_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM founder_sessions').get().n, 0);
});

test('missing, failed or malformed storage closes sign-in, authorization and revocation', async t => {
  const env = fixture(t);
  const session = await activeSession(env);
  const cookie = await pending(env, 'review');
  const failed = { batch() { throw new Error('test failure'); }, prepare() { throw new Error('test failure'); } };
  const broken = { batch: async () => [{ success: true }], prepare: () => ({ bind: () => ({ first: async () => ({}) }) }) };
  for (const db of [undefined, failed, broken]) {
    const unavailable = { ...env, MAPKAI_DB: db };
    assert.equal(await activeSession(unavailable), '');
    assert.equal(await pending(unavailable, 'review'), '');
    assert.equal(await consumePendingFounder(request(cookie), unavailable), null);
    assert.equal(await hasValidFounderAccessCookie(request(session), unavailable), false);
    assert.equal(await revokeFounderSessions(request(session, 'POST'), unavailable, true), false);
    assert.equal(await recordFounderEvent(unavailable, 'logout'), false);
  }
});

test('the event log accepts only fixed categories and timestamps and expires old or excess records', async t => {
  const env = fixture(t);
  const db = env.MAPKAI_DB.sqlite;
  assert.equal(await recordFounderEvent(env, 'login_pending'), true);
  assert.equal(await recordFounderEvent(env, env.MAPKAI_FOUNDER_ACCESS_CODE), false);
  assert.equal(await recordFounderEvent(env, { event: 'upload', email: 'test@example.invalid' }), false);
  const rows = db.prepare('SELECT * FROM founder_events').all();
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]), ['event', 'occurred_at']);
  db.exec('UPDATE founder_events SET occurred_at = 0');
  assert.equal(await recordFounderEvent(env, 'upload'), true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM founder_events').get().n, 1);
  const insert = db.prepare("INSERT INTO founder_events VALUES ('review', ?)");
  for (let n = 0; n < 1000; n++) insert.run(rows[0].occurred_at);
  assert.equal(await recordFounderEvent(env, 'logout_all'), true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM founder_events').get().n, 1000);
  assert.equal(db.prepare('SELECT event FROM founder_events ORDER BY rowid DESC LIMIT 1').get().event, 'logout_all');
});
