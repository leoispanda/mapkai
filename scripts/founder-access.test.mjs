import test from 'node:test';
import assert from 'node:assert/strict';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { onRequest as music } from '../functions/api/music/auth.js';
import { onRequest as pdc } from '../functions/api/pdc/validate-pass.js';
import { onRequest as confirm } from '../functions/api/founder/confirm.js';
import { onRequest as logout } from '../functions/api/founder/logout.js';
import { ensurePdcTables, hasValidFounderAccessCookie } from '../functions/api/pdc/_shared.js';

const origin = 'https://www.mapkai.com';
const issuer = 'https://fixture.cloudflareaccess.com';
const audience = 'a'.repeat(64);
const email = 'owner@example.invalid';
const code = 'synthetic-only';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const publicJwk = { ...await exportJWK(publicKey), kid: 'fixture', alg: 'RS256' };
const cookie = response => response.headers.getSetCookie()[0].split(';')[0];
const post = (path, body, session = '') => new Request(origin + path, { method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: session },
  body: JSON.stringify(body) });
const token = (override = {}) => new SignJWT({
  sub: 'synthetic-id', type: 'app', email, aud: [audience], iss: issuer,
  exp: Math.floor(Date.now() / 1000) + 900, ...override,
}).setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuedAt().sign(privateKey);
const callback = (challenge, jwt) => new Request(origin + '/api/founder/confirm', {
  headers: { Cookie: challenge, 'Cf-Access-Jwt-Assertion': jwt, 'Sec-Fetch-Site': 'cross-site' },
});

function setup(t) {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(String(url), issuer + '/cdn-cgi/access/certs');
    assert.equal(opts.redirect, 'manual');
    return Response.json({ keys: [publicJwk] });
  });
  return { MAPKAI_DB: db, MAPKAI_FOUNDER_ACCESS_CODE: code,
    MAPKAI_FOUNDER_ACCESS_AUD: audience, MAPKAI_FOUNDER_ACCESS_ISSUER: issuer,
    MAPKAI_FOUNDER_ACCESS_EMAIL: email, MAPKAI_PDC_SESSION_SECRET: 'synthetic-only' };
}

test('Both entry points require verified Access and a one-time pending cookie. Logout revokes all devices', async t => {
  const env = setup(t);
  const sessions = [];
  for (const [handler, path, body, destination] of [
    [music, '/api/music/auth', { code }, '/music/?studio=1'],
    [pdc, '/api/pdc/validate-pass', { pass: code }, '/factory-review'],
  ]) {
    const start = await handler({ request: post(path, body), env });
    assert.deepEqual(await start.json(), { requiresVerification: true });
    assert.match(start.headers.get('Cache-Control'), /no-store/);
    const pending = cookie(start);
    const active = s => hasValidFounderAccessCookie(new Request(origin, { headers: { Cookie: s } }), env);
    assert.equal(await active(pending), false);
    const jwt = await token();
    const response = await confirm({ request: callback(pending, jwt), env });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('Location'), destination);
    assert.match(response.headers.getSetCookie()[0], /Max-Age=28800; HttpOnly; SameSite=Lax; Secure/);
    assert.match(response.headers.getSetCookie()[1], /Max-Age=0/);
    assert.equal((await confirm({ request: callback(pending, jwt), env })).status, 403);
    assert.equal(await active(cookie(response)), true);
    sessions.push(cookie(response));
  }
  const route = '/api/founder/logout';
  const cross = post(route, { all: true }, sessions[0]);
  cross.headers.set('Origin', 'https://other.invalid');
  assert.equal((await logout({ request: cross, env })).status, 403);
  const success = await logout({ request: post(route, { all: true }, sessions[0]), env });
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { ok: true });
  for (const session of sessions) {
    const request = new Request(origin + '/api/music/auth', { headers: { Cookie: session } });
    assert.equal((await (await music({ request, env })).json()).owner, false);
  }
  const events = env.MAPKAI_DB.sqlite.prepare('SELECT event FROM founder_events ORDER BY rowid').all();
  assert.deepEqual(events.map(v => v.event), ['login_pending', 'login_success', 'access_denied',
    'login_pending', 'login_success', 'access_denied', 'logout_all']);
});

test('Owner, application, team, expiry and pending state all have to match', async t => {
  const env = setup(t);
  const begin = () => music({ request: post('/api/music/auth', { code }), env });
  const challenge = cookie(await begin());
  for (const claims of [{ email: 'other@example.invalid' }, { aud: ['other'] },
    { iss: 'https://other.cloudflareaccess.com' }, { type: 'org' }, { exp: 1 }]) {
    const response = await confirm({ request: callback(challenge, await token(claims)), env });
    assert.equal(response.status, 403);
    assert.equal(response.headers.has('Set-Cookie'), false);
  }
  assert.equal((await confirm({ request: callback(challenge, ''), env })).status, 403);
  assert.equal((await confirm({ request: callback('', await token()), env })).status, 403);
  env.MAPKAI_FOUNDER_ACCESS_AUD = '';
  assert.equal((await begin()).status, 503);
});

test('Ordinary PDC passes still get a PDC session without administrative verification', async t => {
  const env = setup(t);
  await ensurePdcTables(env.MAPKAI_DB);
  env.MAPKAI_DB.sqlite.exec("INSERT INTO pdc_access_passes(pass_code,batch_id) VALUES('ordinary','fixture')");
  const response = await pdc({ request: post('/api/pdc/validate-pass', { pass: 'ordinary' }), env });
  assert.equal((await response.json()).valid, true);
  assert.match(cookie(response), /^mapkai_pdc_session=/);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});
