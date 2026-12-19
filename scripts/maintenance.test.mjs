import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { COST_GUARD_KEY, COST_GUARD_SCHEMA_SQL } from '../functions/_shared/cost-guard.js';
import { maintain } from '../tools/security-maintenance/monitor.mjs';

const now = Date.parse('2026-12-19T13:00:00Z');
function fixture(t) {
  const db = sqliteBinding();
  const budget = sqliteBinding();
  const env = { MAPKAI_DB: db, CLOUDFLARE_COST_DB: budget };
  t.after(() => { db.sqlite.close(); budget.sqlite.close(); });
  budget.sqlite.exec(COST_GUARD_SCHEMA_SQL);
  budget.sqlite.prepare('INSERT INTO cloudflare_cost_guard VALUES (?,?,0,0,0,?,?)')
    .run(COST_GUARD_KEY, '2026-12-07', 8 * 1024 ** 3, now);
  db.sqlite.exec(`CREATE TABLE rate_limits(rate_key TEXT PRIMARY KEY, reset_at INTEGER);
    INSERT INTO rate_limits VALUES ('private',1),('active',4102444800)`);
  const received = [];
  const run = (time = now, send = text => received.push(text)) => maintain(env, time, send);
  return { run, received, db: db.sqlite, budget: budget.sqlite };
}

test('overlapping invocations notify once, clean only expired records and never change media reservations', async t => {
  const { run, received, db, budget } = fixture(t);
  budget.exec('PRAGMA query_only=ON');
  const results = await Promise.all([run(), run()]);
  assert.equal(results.reduce((n, r) => n + r.removed.rate_limits, 0), 1);
  assert.equal(db.prepare('SELECT rate_key FROM rate_limits').get().rate_key, 'active');
  assert.equal(received.length, 1);
  assert.match(received[0], /storage reservation at 84%/);
  assert.doesNotMatch(received[0], /private|active|@/);
  await run(now + 86400000);
  assert.equal(received.length, 1);
});

test('escalation and period rollover can notify again, downgrades cannot', async t => {
  const { run, received, budget } = fixture(t);
  await run();
  budget.exec('UPDATE cloudflare_cost_guard SET storage_bytes_reserved = 10000000000');
  await run(now+1);
  await run(now+2);
  assert.equal(received.length, 2);
  budget.exec('UPDATE cloudflare_cost_guard SET storage_bytes_reserved = 8800000000');
  await run(now+3);
  assert.equal(received.length, 2);
  await run(Date.parse('2027-01-07T01:00:00Z'));
  assert.equal(received.length, 3);
});

test('failed delivery stays pending and retries after a bounded delay, without disclosing errors', async t => {
  const { run, db, received, budget } = fixture(t);
  await assert.rejects(run(now, () => { throw new Error('private data'); }),
    {message: 'MapKAI notice processing failed'});
  assert.equal(db.prepare('SELECT delivered FROM security_notice_state').get().delivered, 0);
  budget.exec('UPDATE cloudflare_cost_guard SET storage_bytes_reserved = 4000000000');
  await run(now + 600000);
  assert.equal(received.length, 0);
  await run(now + 1800000);
  assert.equal(received.length, 1);
  assert.equal(db.prepare('SELECT delivered FROM security_notice_state').get().delivered, 1);
});

test('auth and administrative alerts are combined, exclude details and ignore old events', async t => {
  const { run, db, received } = fixture(t);
  db.exec('CREATE TABLE founder_events(event TEXT, occurred_at INTEGER)');
  const add = db.prepare('INSERT INTO founder_events VALUES (?,?)');
  for (let i=0; i<5; i++) add.run('login_failed', now/1000);
  add.run('passes_failed', now/1000-900);
  add.run('review_failed', now/1000-10);
  add.run('private', now/1000);
  const a = await run();
  assert.deepEqual(a.signals, ['r2_storage','auth_failures']);
  assert.equal(received.length, 1);
  assert.doesNotMatch(received[0], /private|passes_failed/);
  add.run('passes_partial', now/1000);
  assert.equal((await run()).delivered, 1);
  assert.match(received[1], /admin write failures/);
});

test('unexpected cleanup schema or usage outage reports an issue without disclosing rows', async t => {
  const { run, db, budget, received } = fixture(t);
  db.exec('CREATE TABLE founder_sessions(private TEXT)');
  budget.exec('DROP TABLE cloudflare_cost_guard');
  const result = await run();
  assert.deepEqual(result.signals, ['media_unavailable','retention_failed']);
  assert.equal(result.removed, null);
  assert.equal(received.length, 1);
  assert.doesNotMatch(received[0], /private|SQLITE|founder_sessions/);
});
