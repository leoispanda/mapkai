import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { runRetention } from '../functions/_shared/retention.js';
import { createPendingFounderCookie, recordFounderEvent } from '../functions/_shared/founder-sessions.js';
import { acquireAiCall } from '../functions/api/_shared/ai-usage.js';
import { checkRateLimit } from '../functions/api/_shared/rate-limit.js';
import { LISTENING_SCHEMA, SAVE_SESSION } from '../functions/api/music/_listening-shared.js';
import { INSERT_VOTE_SQL, VOTE_SCHEMA_SQL } from '../functions/api/music/_votes-shared.js';

const midnight = Date.UTC(2026, 11, 19) / 1000;
const now = midnight + 300;
const nowMs = now * 1000 + 999;
const auditCutoff = now - 30 * 86400;
const migration = name => readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8');

function fixture(t) {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  return db;
}

async function initialized(t) {
  const db = fixture(t);
  t.mock.method(Date, 'now', () => nowMs);
  const env = { MAPKAI_DB: db, MAPKAI_FOUNDER_ACCESS_CODE: 'synthetic-only' };
  const origin = 'https://owner.example.invalid';
  const request = new Request(origin, { method: 'POST', headers: { Origin: origin } });
  assert.ok(await createPendingFounderCookie(env, request, 'music'));
  assert.ok(await recordFounderEvent(env, 'login_success'));
  assert.ok((await checkRateLimit(db, 'current', { limit: 1, windowSeconds: 30 })).ok);
  assert.equal((await acquireAiCall(db, 'pdc', 'current')).status, 200);
  return db;
}

test('existing expiry rules, UTC rollover and live leases survive a scheduled run', async t => {
  const db = await initialized(t);
  db.sqlite.exec(`
    INSERT INTO rate_limits VALUES ('stale', 5, ${now}), ('live', 5, ${now + 1});
    INSERT INTO founder_sessions VALUES
      ('expired1', 'pending', 'review', ${now - 1}), ('expired2', 'claimed', 'music', ${now}),
      ('expired3', 'active', NULL, ${now}), ('fresh', 'active', NULL, ${now + 1});
    INSERT INTO founder_events VALUES ('logout', ${auditCutoff}), ('login_failed', ${auditCutoff + 1});
    INSERT INTO gemini_usage VALUES
      ('expired', 'pdc', 'caller', ${now - 600}, ${now}),
      ('burst', 'pdc', 'caller', ${now - 599}, 0),
      ('lease', 'speakingToken', 'caller', ${now - 900}, ${now + 1}),
      ('daily', 'pdc', 'caller', ${midnight}, 0);
  `);
  const counts = { rate_limits: 1, founder_sessions: 3, gemini_usage: 1, founder_events: 1 };
  db.sqlite.exec('PRAGMA query_only=ON');
  assert.deepEqual(await runRetention(db, nowMs, { dryRun: true }), { dryRun: true, counts, total: 6, missing: [] });
  db.sqlite.exec('PRAGMA query_only=OFF');
  assert.deepEqual(await runRetention(db), { dryRun: false, counts, total: 6, missing: [] });
  assert.equal((await runRetention(db)).total, 0);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM founder_sessions WHERE expires_at > ?").get(now).n, 2);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM founder_events WHERE occurred_at > ?").get(auditCutoff).n, 2);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE reset_at > ?").get(now).n, 2);
  assert.deepEqual(db.sqlite.prepare("SELECT id FROM gemini_usage WHERE requester = 'caller' ORDER BY id").all()
    .map(row => row.id), ['burst', 'daily', 'lease']);
  // Later that same day only the rolling window and lease have expired.
  assert.equal((await runRetention(db, nowMs + 900_000)).counts.gemini_usage, 2);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM gemini_usage WHERE id = 'daily'").get().n, 1);
});

test('missing tables are skipped without initialization, backlog drains in bounded batches', async t => {
  const db = fixture(t);
  assert.equal((await runRetention(db, nowMs)).missing.length, 4);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM sqlite_master').get().n, 0);
  db.sqlite.exec(migration('0004_rate_limits'));
  db.sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 503)
    INSERT INTO rate_limits SELECT 'k' || i, 1, ${now} FROM n`);
  const preview = await runRetention(db, nowMs, { dryRun: true });
  assert.equal(preview.total, 500);
  assert.deepEqual(preview.missing, ['founder_sessions', 'gemini_usage', 'founder_events']);
  assert.equal((await runRetention(db, nowMs)).total, 500);
  assert.equal((await runRetention(db, nowMs, { batchSize: 2 })).total, 2);
  assert.equal((await runRetention(db, nowMs)).total, 1);
  assert.equal((await runRetention(db, nowMs)).total, 0);
});

test('records renewed after discovery are not removed', async t => {
  const db = await initialized(t);
  db.sqlite.exec(`UPDATE rate_limits SET reset_at = ${now}; UPDATE founder_sessions SET expires_at = ${now};
    UPDATE gemini_usage SET started_at = ${now - 800}, lease_until = 0`);
  const batch = db.batch;
  db.batch = statements => {
    db.sqlite.exec(`UPDATE rate_limits SET reset_at = ${now + 1}; UPDATE founder_sessions SET expires_at = ${now + 1};
      UPDATE gemini_usage SET lease_until = ${now + 1}`);
    return batch(statements);
  };
  assert.equal((await runRetention(db, nowMs)).total, 0);
});

test('contact records, expired passes, feedback, music totals and retry keys stay intact', async t => {
  const db = fixture(t);
  const sql = db.sqlite;
  sql.exec(migration('0001_contact_messages'));
  sql.exec(migration('0002_pdc_private_pilot'));
  sql.exec(migration('0004_rate_limits'));
  sql.exec(`INSERT INTO rate_limits VALUES ('expired', 1, 1);
    INSERT INTO contact_messages (message, created_at) VALUES ('fixture', '2001-01-01');
    INSERT INTO pdc_access_passes (pass_code, batch_id, status, expires_at) VALUES ('sample', 'batch', 'expired', '2001-01-01');
    INSERT INTO pdc_feedback (pass_code) VALUES ('sample');`);
  for (const statement of [...VOTE_SCHEMA_SQL, ...LISTENING_SCHEMA]) sql.exec(statement);
  const retry = () => {
    sql.prepare(INSERT_VOTE_SQL).run('vote', 'song', 'like', 1);
    sql.prepare(SAVE_SESSION).run('session', 'song', 5_000, 10_000, 0, 1);
  };
  retry();
  const business = () => ['contact_messages', 'pdc_access_passes', 'pdc_feedback', 'music_vote_events',
    'music_vote_totals', 'music_listening_sessions', 'music_listening_totals']
    .map(table => sql.prepare(`SELECT * FROM ${table}`).all());
  const before = business();
  assert.equal((await runRetention(db, nowMs)).total, 1);
  assert.deepEqual(business(), before);
  retry();
  assert.deepEqual(business(), before);
});

test('schema and database errors are sanitized, not treated as missing tables', async t => {
  const db = fixture(t);
  db.sqlite.exec(migration('0004_rate_limits'));
  db.sqlite.exec("INSERT INTO rate_limits VALUES ('stale', 1, 1); CREATE TABLE founder_sessions (other INTEGER)");
  await assert.rejects(runRetention(db, nowMs), /^Error: Retention database operation failed$/);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM rate_limits').get().n, 1);
  await assert.rejects(runRetention({ prepare() { throw new Error('simulated private diagnostic'); } }, nowMs),
    /^Error: Retention database operation failed$/);
  await assert.rejects(runRetention(db, nowMs, { dryRun: 'true' }), TypeError);
  await assert.rejects(runRetention(db, nowMs, { batchSize: 501 }), TypeError);
  await assert.rejects(runRetention(db, NaN), TypeError);
});
