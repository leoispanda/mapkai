import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { astraLedger, priceUsage } from '../functions/api/pdc/astra-billing.js';

function setup(t) {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  return (meeting = crypto.randomUUID(), request = crypto.randomUUID()) => astraLedger(db, meeting, request);
}

test('cache reads and cache writes replace ordinary input, with no second charge for reasoning', () => {
  const usage = { input_tokens: 12000, output_tokens: 500, output_tokens_details: { reasoning_tokens: 200 },
    input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 7000,
      cache_write_tokens_details: { ttl_30m_tokens: 5000, ttl_12h_tokens: 2000 } } };
  assert.equal(priceUsage(usage).charged, 1196000);
  assert.equal(priceUsage({ input_tokens: 1, output_tokens: 0, input_tokens_details: { cached_tokens: 1 } }).charged, 4);
  for (const bad of [null, {}, { ...usage, input_tokens: 10999 }, { ...usage, output_tokens: -1 },
    { ...usage, input_tokens: 272001 }, { ...usage, output_tokens: 0.45 },
    { ...usage, input_tokens_details: { ...usage.input_tokens_details, cache_write_tokens: 5 } }]) {
    assert.throws(() => priceUsage(bad), { code: 'ASTRA_USAGE_PENDING' });
  }
});

test('simultaneous meetings cannot reserve the same final dollar, including across new ledger instances', async t => {
  const ledger = setup(t);
  const a = await ledger(), b = await ledger();
  // One dollar per reservation including the framing allowance.
  const body = 'a'.repeat(75904);
  const reserve = session => session.reserve(body, 5000);
  for (let i = 0; i < 9; i++) await reserve(a);
  const claims = await Promise.allSettled([reserve(a), reserve(b)]);
  assert.equal(claims.filter(c => c.status === 'fulfilled').length, 1);
  assert.equal(claims.find(c => c.status === 'rejected').reason.code, 'ASTRA_BUDGET_LIMIT');
  const next = await ledger();
  assert.equal((await next.summary()).remainingUsd, 0);
  await assert.rejects(next.reserve('a', 1), { code: 'ASTRA_BUDGET_LIMIT' });
  const settle = claims.find(c => c.status === 'fulfilled').value;
  await settle({ input_tokens: 10000, output_tokens: 1000 });
  await assert.rejects(settle(null), { code: 'ASTRA_USAGE_PENDING' });
  const bill = await next.summary();
  assert.equal(bill.heldUsd, 9);
  assert.equal(bill.remainingUsd, 0.88);
  assert.equal(bill.spentUsd, 0.12);
});

test('estimates account for multibyte text, and unknown usage never silently restores funds', async t => {
  const ledger = setup(t);
  const meeting = crypto.randomUUID();
  const a = await ledger(meeting);
  const settle = await a.reserve('中文', 5000);
  await assert.rejects(settle({}), { code: 'ASTRA_USAGE_PENDING' });
  const b = await ledger(meeting);
  const receipt = await b.summary();
  assert.equal(receipt.meetingHeldUsd, 0.24102);
  assert.equal(receipt.heldUsd, 0.24102);
  assert.equal(receipt.spentUsd, 0);
  await assert.rejects(b.reserve('文'.repeat(93000), 5000), { code: 'ASTRA_CONTEXT_LIMIT' });
  await assert.rejects(b.reserve('test', 16001), { code: 'ASTRA_UNAVAILABLE' });
});

test('the first receipt is empty and duplicate request IDs cannot displace an existing hold', async t => {
  const ledger = setup(t);
  const request = crypto.randomUUID();
  const a = await ledger('', request);
  assert.equal((await a.summary()).meetingId, '');
  const first = await ledger(crypto.randomUUID(), request);
  const second = await ledger(crypto.randomUUID(), request);
  const settle = await first.reserve('trial', 5000);
  await assert.rejects(second.reserve('trial', 5000), { code: 'ASTRA_DUPLICATE' });
  await settle(null);
  assert.equal((await a.summary()).remainingUsd, 10);
});

test('a late settlement and a missing receipt both stay with the day of reservation', async t => {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  const meeting = crypto.randomUUID(), receipt = crypto.randomUUID();
  const old = await astraLedger(db, meeting, crypto.randomUUID(), receipt);
  const oneDollar = 'x'.repeat(75904);
  const settleLate = await old.reserve(oneDollar, 5000);
  for (let i = 0; i < 9; i++) await old.reserve(oneDollar, 5000);
  assert.equal((await old.summary()).limitReached, true);
  await assert.rejects(old.checkCapacity(oneDollar, 5000), { code: 'ASTRA_BUDGET_LIMIT' });
  db.sqlite.exec("UPDATE pdc_astra_calls SET created_at = unixepoch('now','start of day') - 1");
  const current = await astraLedger(db, '', '');
  const visitor = await astraLedger(db, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID());
  assert.equal((await current.summary()).remainingUsd, 10);
  await visitor.checkCapacity(oneDollar, 5000);
  const settleNew = await visitor.reserve(oneDollar, 5000);
  db.sqlite.exec("UPDATE pdc_astra_calls SET created_at = unixepoch('now','start of day') WHERE created_at >= unixepoch('now','start of day')");
  await settleLate({ input_tokens: 10000, output_tokens: 1000 });
  assert.equal((await current.summary()).remainingUsd, 9);
  await settleNew({ input_tokens: 1000, output_tokens: 100 });
  const day = await current.summary();
  assert.equal(day.remainingUsd, 9.988);
  assert.equal(day.spentUsd, 0.012);
  assert.equal(day.meetingUsd, 0);
  assert.equal(day.heldUsd, 0);
  assert.equal(day.limitReached, false);
  const previous = await old.summary();
  assert.equal(previous.meetingUsd, 0.12);
  assert.equal(previous.meetingHeldUsd, 9);
  assert.equal(previous.remainingUsd, day.remainingUsd);
});
