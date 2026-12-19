import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { issueFounderTestCookie } from './fixtures/founder-session.mjs';
import { COST_GUARD_SCHEMA_SQL } from '../functions/_shared/cost-guard.js';
import { recordFounderEvent } from '../functions/_shared/founder-sessions.js';
import { onRequest as messages } from '../functions/api/contact-messages.js';
import { onRequest as passes } from '../functions/api/pdc/generate-passes.js';
import { onRequest as music } from '../functions/api/music/tracks.js';
import { onRequest as review } from '../functions/api/factory/review.js';
import { CATALOG_KEY } from '../functions/api/factory/_media.js';
import { reviewKey, SCORE_KEYS } from '../functions/api/factory/_reviews.js';

const origin = 'https://owner.example.invalid';
const privateText = 'owner-note@example.invalid';
const item = { id: 'private-sample', fieldId: '04', sha256: 'a'.repeat(64), fileSize: 100 };
item.objectKey = `raw/${item.fieldId}/${item.id}/${item.sha256}.mp4`;

async function fixture(t) {
  const db = sqliteBinding();
  const quota = sqliteBinding();
  t.after(() => { db.sqlite.close(); quota.sqlite.close(); });
  quota.sqlite.exec(COST_GUARD_SCHEMA_SQL);
  let savedReview;
  const bucket = {
    async get(key) {
      if (key === CATALOG_KEY) return { json: async () => ({
        schemaVersion: 'mapkai-private-video-catalog.v1', visibility: 'FOUNDER_ONLY', items: [item],
      }) };
      assert.equal(key, reviewKey(item));
      return savedReview ? { etag: 'etag', json: async () => savedReview } : null;
    },
    async put(key, value) {
      if (key === reviewKey(item)) savedReview = JSON.parse(new TextDecoder().decode(value));
      return { size: value.size, etag: 'etag' };
    },
  };
  const env = { MAPKAI_DB: db, MAPKAI_FOUNDER_ACCESS_CODE: 'synthetic-only',
    CLOUDFLARE_COST_DB: quota, MAPKAI_REVIEW_MEDIA: bucket };
  const cookie = (await issueFounderTestCookie(env, origin)).split(';')[0];
  assert.ok(cookie);
  const send = (handler, body, method = 'POST', authenticated = true) => {
    const headers = { 'X-MapKAI-Founder': 'true', Origin: origin, Cookie: authenticated ? cookie : '' };
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    return handler({ request: new Request(origin + '/?id=' + item.id, { method, headers, body }), env });
  };
  function expectEvents(...expected) {
    // Assert the entire row shape and values. No additional identifier, note,
    // error string, email, pass code, title or session field is permitted.
    const exists = db.sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='founder_events'").get();
    const events = exists ? db.sqlite.prepare('SELECT * FROM founder_events ORDER BY rowid').all() : [];
    assert.deepEqual(events.map(row => row.event), expected);
    for (const row of events) {
      assert.deepEqual(Object.keys(row), ['event', 'occurred_at']);
      assert.ok(Number.isSafeInteger(row.occurred_at));
    }
  }
  return { env, send, expectEvents, sql: db.sqlite, bucket };
}

function song() {
  const bytes = new Uint8Array(834);
  for (const offset of [0, 417]) bytes.set([0xff, 0xfb, 0x90, 0x00], offset);
  const form = new FormData();
  form.set('language', 'en');
  form.set('title', privateText);
  form.set('file', new File([bytes], 'sample.mp3', { type: 'audio/mpeg' }));
  return form;
}

function decision(value, revision) {
  return {
    commandId: 'synthetic-command-' + revision, expectedRevision: revision,
    review: {
      schemaVersion: 'mapkai-human-video-review.v1', generationAttemptId: item.id,
      rawVideoSha256: item.sha256, fieldId: item.fieldId, decision: value,
      scores: Object.fromEntries(SCORE_KEYS.map(key => [key, 8])),
      strengths: privateText, weaknesses: privateText, missingKnowledge: '', openingApproach: '',
      genericAiFeeling: 'Low', keepWatching: 'Yes',
    },
  };
}

test('anonymous writes, reads, and invalid forms produce no administrative audit entries', async t => {
  const { send, expectEvents } = await fixture(t);
  for (const [handler, method] of [[messages, 'PATCH'], [passes, 'POST'], [review, 'POST'], [music, 'POST']]) {
    const denied = await send(handler, {}, method, false);
    assert.ok([401, 403].includes(denied.status));
  }
  assert.equal((await send(messages, undefined, 'GET')).status, 200);
  assert.equal((await send(review, undefined, 'GET')).status, 200);
  assert.equal((await send(messages, {}, 'PATCH')).status, 400);
  assert.equal((await send(review, {})).status, 400);
  assert.equal((await send(music, {})).status, 415);
  expectEvents();
});

test('message changes, archiving, missing records and failed writes are distinguished without message data', async t => {
  const { send, expectEvents, sql } = await fixture(t);
  await send(messages, undefined, 'GET');
  sql.prepare('INSERT INTO contact_messages (id, message) VALUES (10, ?)').run(privateText);
  const edit = (id, status) => send(messages, { id, status, founder_note: privateText }, 'PATCH');
  await edit(99, 'new');
  expectEvents();
  assert.equal((await edit(10, 'reviewed')).status, 200);
  assert.equal((await edit(10, 'archived')).status, 200);
  sql.exec("CREATE TRIGGER reject_update BEFORE UPDATE ON contact_messages BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  await assert.rejects(edit(10, 'reviewed'), /fixture failure/);
  expectEvents('message_updated', 'message_archived', 'message_update_failed');
});

test('pass issuance records one event per request and distinguishes partial results from total failure', async t => {
  const { send, expectEvents, sql } = await fixture(t);
  const issue = async batch_id => (await (await send(passes, { count: 3, batch_id })).json()).passes;
  assert.equal((await issue('batch-1')).length, 3);
  sql.exec(`CREATE TRIGGER limit_batch BEFORE INSERT ON pdc_access_passes
    WHEN EXISTS (SELECT 1 FROM pdc_access_passes WHERE batch_id = NEW.batch_id)
    BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`);
  assert.equal((await issue(privateText)).length, 1);
  assert.equal((await issue(privateText)).length, 0);
  expectEvents('passes_issued', 'passes_partial', 'passes_failed');
});

test('only completed music publication counts as a success', async t => {
  const { send, expectEvents, bucket } = await fixture(t);
  assert.equal((await send(music, song())).status, 201);
  const put = bucket.put;
  bucket.put = (key, value) => key.startsWith('music/tracks/') ? null : put(key, value);
  assert.equal((await send(music, song())).status, 503);
  expectEvents('music_published', 'music_publish_failed');
});

test('video decisions have separate categories and a replay does not duplicate the original event', async t => {
  const { send, expectEvents, bucket } = await fixture(t);
  const accept = decision('Accept', 0);
  assert.equal((await send(review, accept)).status, 200);
  assert.equal((await (await send(review, accept)).json()).replayed, true);
  assert.equal((await send(review, decision('Regenerate', 1))).status, 200);
  bucket.put = async () => { throw new Error(privateText); };
  assert.equal((await send(review, decision('Accept', 2))).status, 503);
  expectEvents('review_accepted', 'review_regenerate', 'review_failed');
});

test('repeated storage errors coalesce per category for 60 seconds without suppressing authentication events', async t => {
  const { env, expectEvents } = await fixture(t);
  const start = Date.UTC(2026, 11, 19);
  const clock = t.mock.method(Date, 'now', () => start);
  const log = name => recordFounderEvent(env, name);
  await Promise.all(Array.from({ length: 10 }, () => log('passes_failed')));
  await log('music_publish_failed');
  await log('login_failed');
  await log('login_failed');
  clock.mock.mockImplementation(() => start + 59999);
  await log('passes_failed');
  clock.mock.mockImplementation(() => start + 60000);
  await log('passes_failed');
  assert.equal(await log(privateText), false);
  assert.equal(await log({ event: 'music_published', description: privateText }), false);
  expectEvents('passes_failed', 'music_publish_failed', 'login_failed', 'login_failed', 'passes_failed');
});

test('a failed audit transaction cannot undo or misreport a successful administrative operation', async t => {
  const { send, expectEvents, sql } = await fixture(t);
  sql.exec(`CREATE TABLE founder_events (event TEXT NOT NULL, occurred_at INTEGER NOT NULL);
    CREATE TRIGGER reject_audit BEFORE INSERT ON founder_events BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END`);
  await send(messages, undefined, 'GET');
  sql.prepare('INSERT INTO contact_messages (id, message) VALUES (1, ?)').run(privateText);
  assert.equal((await send(messages, { id: 1, status: 'archived' }, 'PATCH')).status, 200);
  assert.equal(sql.prepare('SELECT status FROM contact_messages WHERE id = 1').get().status, 'archived');
  assert.equal((await (await send(passes, { count: 1 })).json()).passes.length, 1);
  assert.equal((await send(review, decision('Accept', 0))).status, 200);
  assert.equal((await send(music, song())).status, 201);
  expectEvents();
});
