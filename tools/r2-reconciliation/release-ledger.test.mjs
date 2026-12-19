import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  COST_GUARD_KEY, COST_GUARD_SCHEMA_SQL, R2_OUTCOMES_SCHEMA_SQL, COST_GUARD_RESERVATION_SQL,
  R2_PUT_OUTCOME_SQL, wrapR2Bucket,
} from '../../functions/_shared/cost-guard.js';
import { createReleaseLedger } from './release-ledger.mjs';

test('a two-rendition release retains its journal counters and records only verified results', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(COST_GUARD_SCHEMA_SQL);
  sqlite.exec(R2_OUTCOMES_SCHEMA_SQL);
  const db = createReleaseLedger(async (sql, params) => {
    const args = sql === COST_GUARD_RESERVATION_SQL
      ? [Object.fromEntries(params.map((value, i) => ['?' + (i + 1), value]))] : params;
    return [{ success: true, results: sqlite.prepare(sql).all(...args) }];
  });
  assert.equal(await db.read(), null);
  const bucket = wrapR2Bucket({
    async put(key, value, options) {
      assert.equal(options.onlyIf.etagDoesNotMatch, '*');
      if (key === 'uncertain') throw new Error('lost response');
      return key === 'exists' ? null : { size: value.byteLength };
    },
  }, { CLOUDFLARE_COST_DB: db });
  const put = key => bucket.put(key, new Uint8Array(64), { onlyIf: { etagDoesNotMatch: '*' } });
  for (const [key, count] of [['hd', 1], ['phone', 2], ['exists', 3]]) {
    await put(key);
    assert.equal(db.lastLedger.guard_key, COST_GUARD_KEY);
    assert.equal(db.lastLedger.class_a_used, count);
    assert.equal(db.lastLedger.upload_bytes_used, count * 64);
  }
  await assert.rejects(put('uncertain'), /lost response/);
  assert.equal((await db.read()).upload_bytes_used, 256);
  const rows = sqlite.prepare('SELECT upload_end, bytes, outcome FROM r2_put_outcomes ORDER BY upload_end').all();
  assert.deepEqual(rows.map(row => Object.values(row)), [
    [64, 64, 'stored'], [128, 64, 'stored'], [192, 64, 'rejected'],
  ]);
});

test('release adapters expose a fixed read and exactly two write statements', async () => {
  const db = createReleaseLedger(async () => [{ success: false, results: [] }]);
  for (const sql of [COST_GUARD_RESERVATION_SQL, R2_PUT_OUTCOME_SQL]) {
    assert.throws(() => db.prepare(sql + ' '));
    assert.throws(() => db.prepare(sql).bind());
  }
  assert.throws(() => db.prepare('SELECT 1'));
  await assert.rejects(db.read());
  assert.equal(db.lastLedger, null);
});
