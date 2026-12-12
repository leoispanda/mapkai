import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { onRequestPost } from '../functions/api/emba/register.js';

const root = new URL('../public/learning/emba/fd-context-storyflow/', import.meta.url);
const academy = readFileSync(new URL('script.js', root), 'utf8');
const html = readFileSync(new URL('index.html', root), 'utf8');
const sample = { eventId: 'flagship-the-club', name: 'Sample', title: 'Lead', email: 'sample@example.invalid',
  company: 'Example', strategicChallenge: 'Team growth', contribution: 'Experience' };
const post = (body, env) => onRequestPost({ request: { json: async () => body }, env });

test('ordinary activity is a local example even offline, after a double click or with an old registration', () => {
  assert.doesNotMatch(html, /id="reg-|Registration Confirmed|secured your seat/i);
  assert.match(html, /No registration was saved, no seat was reserved and no email was sent/);
  assert.match(academy, /fd-club\/#interest/);
  assert.doesNotMatch(academy, /mapkai_fd_registered_events|RSVP OPEN|\/api\/emba\/register/);
  let init, runDemo, focus = 0, requests = 0;
  const elements = {
    '#event-modal': { hidden: true, addEventListener() {} },
    '#modal-demo-result': { hidden: true, focus() { focus++; } },
    '#btn-modal-submit': { addEventListener(type, cb) { if (type === 'click') runDemo = cb; } },
  };
  const ctx = vm.createContext({
    URLSearchParams, window: { addEventListener() {}, location: { search: '', hash: '' } },
    document: { body: { style: {} }, addEventListener(_, cb) { init = cb; },
      querySelector: key => elements[key], querySelectorAll: () => [] },
    localStorage: { getItem: () => '["flagship-ideation"]', setItem: () => assert.fail('Unexpected write') },
    fetch: async () => { requests++; throw new Error('offline'); },
  });
  vm.runInContext(academy, ctx);
  for (const fn of ['renderPortraitCredits', 'renderDashboard', 'renderStory', 'switchView']) ctx[fn] = () => {};
  init();
  const event = Object.freeze({ id: 'flagship-ideation', seatsLeft: 1 });
  ctx.openEventModal(event);
  runDemo(); runDemo();
  assert.equal(focus, 1);
  assert.equal(elements['#modal-demo-result'].hidden, false);
  assert.equal(elements['#btn-modal-submit'].disabled, true);
  ctx.closeEventModal();
  ctx.openEventModal({ id: sample.eventId });
  assert.equal(elements['#event-modal'].hidden, true);
  ctx.openEventModal(event);
  assert.equal(elements['#modal-demo-result'].hidden, true);
  assert.equal(elements['#btn-modal-submit'].disabled, false);
  assert.equal(requests, 0);
});

test('old ordinary registration requests cannot trigger a database write or an email', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const db = { prepare: t.mock.fn(() => { throw new Error('offline'); }) };
  for (const env of [{}, { MAPKAI_DB: db, RESEND_API_KEY: 'test-only' }]) {
    const response = await post({ ...sample, eventId: 'flagship-ideation' }, env);
    assert.equal(response.status, 410);
    const data = await response.json();
    assert.equal(data.ok, false);
    assert.equal(data.saved, false);
    assert.equal(data.emailed, false);
    assert.equal(data.code, 'DEMO_ONLY');
  }
  assert.equal(calls.mock.callCount(), 0);
  assert.equal(db.prepare.mock.callCount(), 0);
});

test('Club interest still requires persistence and reports notification independently', async t => {
  t.mock.method(console, 'error', () => {});
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const unavailable = { prepare: () => { throw new Error('offline'); } };
  for (const MAPKAI_DB of [undefined, unavailable]) {
    const response = await post(sample, { MAPKAI_DB, RESEND_API_KEY: 'test-only' });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).saved, false);
  }
  assert.equal(calls.mock.callCount(), 0);
  const writes = [];
  const db = { prepare(sql) { return { bind() { return this; }, async run() {
    writes.push(sql.trim().split(' ')[0]); return { success: true, meta: { last_row_id: 1 } };
  } }; } };
  for (const status of ['failed', 'sent']) {
    if (status === 'sent') calls.mock.mockImplementation(async () => new Response(null, { status: 200 }));
    const response = await post(sample, { MAPKAI_DB: db, RESEND_API_KEY: 'test-only', EMAIL_FROM: 'sender@example.invalid', ADMIN_EMAIL: 'admin@example.invalid' });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.saved, true);
    assert.equal(data.notification.status, status);
  }
  assert.deepEqual(writes, ['CREATE', 'INSERT', 'CREATE', 'INSERT', 'UPDATE']);
  assert.equal(calls.mock.callCount(), 2);
});
