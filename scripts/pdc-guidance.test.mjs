import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { onRequest } from '../functions/api/pdc/astra.js';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const question = 'Should I take the pilot project?';
const condition = n => '🚲\n' + '中'.repeat(n - 7) + '禁止夜班';
const endpoint = (body, database) => onRequest({
  request: new Request('https://www.mapkai.com/api/pdc/astra', {
    method: 'POST', headers: {
      'Content-Type': 'application/json', Origin: 'https://www.mapkai.com',
      'X-PDC-Meeting-ID': crypto.randomUUID(), 'X-PDC-Request-ID': crypto.randomUUID(),
      'X-PDC-Receipt-ID': crypto.randomUUID(),
    },
    body: JSON.stringify({ user_question: question, ...body }),
  }),
  env: { openai_free_credit_key: 'sk-synthetic-' + crypto.randomUUID(), MAPKAI_DB: database },
});

test('Astra receives whole active conditions for discussion and recap, including legacy formats', async t => {
  const database = sqliteBinding();
  t.after(() => database.sqlite.close());
  const request = body => endpoint(body, database);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls.push(JSON.parse(options.body).input);
    return Response.json({ error: { code: 'rate_limit_exceeded' } }, { status: 429 });
  });
  t.mock.method(console, 'warn', () => {});
  for (const action of [{ continue_phase: true }, { final_recap: true }]) {
    const texts = [299, 500, 501, 4000].map(condition);
    for (const length of [6, 9]) {
      const entries = Array.from({ length }, (_, i) => ({ id: 'key-' + i, text: texts[i] || 'Extra ' + i }));
      const response = await request({ ...action, user_interventions: [...entries, entries[0]] });
      assert.equal(response.status, 429);
      const prompt = calls.at(-1);
      for (const entry of entries) assert.ok(prompt.includes(entry.text));
      assert.equal(prompt.split(texts[0]).length, 2);
    }
    const legacy = action.final_recap ? { user_interventions: [condition(4000)] } : { user_intervention: condition(4000) };
    assert.equal((await request({ ...action, ...legacy })).status, 429);
    assert.ok(calls.at(-1).includes(condition(4000)));
    const count = calls.length;
    const invalid = await request({ ...action, user_interventions: [{ id: 'x', text: condition(4001) }] });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, 'GUIDANCE_TOO_LONG');
    assert.equal((await request({ ...action, user_intervention: condition(4001) })).status, 400);
    assert.equal((await request({ ...action, user_question: 'a'.repeat(8001) })).status, 400);
    assert.equal((await request({ ...action, previous_summary: '中'.repeat(66000) })).status, 413);
    assert.equal(calls.length, count);
  }
  assert.equal((await request({ continue_phase: true, user_question: 'b'.repeat(8000), user_intervention: condition(4000).replace('\n', '\r\n') })).status, 429);
  assert.ok(calls.at(-1).includes(condition(4000)));
});

const uiNames = [
  'pdcAstraReceiptHeaders', 'acceptPdcAstraBill',
  'createPdcBaseState', 'preparePdcGuidance', 'acceptPdcGuidance', 'renderPdcPhaseGuidance',
  'updatePdcGuidance', 'removePdcCondition', 'serializePdcContext', 'getPdcPhases',
  'continuePdcPhase', 'requestNextPdcPhase', 'requestPdcFinalRecap', 'stopAndSummarizePdc',
  'isCurrentPdcGeneration', 'cancelPdcGenerationRequest', 'fetchPdcGeneration', 'getPdcRequestErrorMessage',
  'getNextPdcPhaseSpec', 'getPdcPhaseLabel', 'clampPdcIndex', 'isPdcPreparedResponse', 'isPdcPlaybackActive',
];
const uiSource = uiNames.map(name => {
  const fn = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^\\}', 'm'))?.[0];
  assert.ok(fn, name);
  return fn;
}).join('\n');
const live = () => Response.json({
  ok: true, provider: 'openai', phase: { roundNumber: 2, phaseType: 'A', dialogue: [{ text: 'Example' }] },
  recap: { decisionFrame: 'Pilot' },
});
function client() {
  const draft = { value: '', scrollIntoView() {} };
  const requests = [];
  const ctx = vm.createContext({
    AbortController, TextEncoder, crypto, isPdcAstraRoute: () => true,
    pdcGenerationRequest: null, pdcGenerationTimeoutMs: 100,
    setTimeout(callback) { ctx.timeOut = callback; }, clearTimeout() {},
    document: { querySelector: () => draft }, t: key => key, escapeHtml: String,
    renderPdcPilot() { draft.value = ctx.pdcState.pendingPhaseGuidance; },
    beginPdcWarmup() {}, cancelPdcWarmup() {}, finishPdcWarmup() {}, beginPdcPhasePlayback() {},
    getPdcRosterPersonas: () => [], buildPdcCompactPhaseMemory: () => ({}), normalizePdcPhase: phase => phase,
    normalizePdcReintroducedForDisplay: () => null, normalizePdcRecapSectionsForDisplay: x => x,
    appendPdcMemberHistoryFromPhase() {}, applyPdcRosterUpdate() {}, reply: live,
    fetch: async (_url, options) => { requests.push(JSON.parse(options.body)); return ctx.reply(options.signal); },
  });
  vm.runInContext(uiSource, ctx);
  ctx.pdcState = ctx.createPdcBaseState({
    astra: { meetingId: crypto.randomUUID(), receiptId: crypto.randomUUID(), billing: {} },
    question, pdcSessionId: 'session', recap: { councilRoom: {} },
    pdcPhases: [{ roundNumber: 1, phaseType: 'A', dialogue: [{ text: 'Start' }] }],
  });
  return { ctx, draft, requests, state: ctx.pdcState };
}

test('oversize paste stays editable, retries reuse ids, edits and removals reach the recap', async () => {
  const { ctx, draft, requests, state } = client();
  draft.value = condition(4001);
  await ctx.continuePdcPhase();
  await ctx.stopAndSummarizePdc();
  assert.equal(requests.length, 0);
  assert.match(ctx.renderPdcPhaseGuidance(), /4001\/4000/);
  assert.equal(draft.value, condition(4001));
  draft.value = condition(4000);
  ctx.reply = () => Response.json({ code: 'MODEL_RATE_LIMITED' }, { status: 429 });
  await ctx.continuePdcPhase();
  assert.equal(state.userInterventions.length, 0);
  assert.equal(draft.value, condition(4000));
  ctx.reply = live;
  await ctx.continuePdcPhase();
  assert.deepEqual(requests[0].user_interventions, requests[1].user_interventions);
  for (let i = 2; i <= 9; i++) {
    draft.value = 'Extra ' + i;
    await ctx.continuePdcPhase();
    assert.equal(requests.at(-1).user_interventions[0].text, condition(4000));
  }
  assert.equal(new Set(state.userInterventions.map(x => x.id)).size, 9);
  ctx.removePdcCondition('condition-1');
  ctx.updatePdcGuidance({ dataset: { pdcCondition: 'condition-2' }, value: 'new', closest: () => ({ querySelector: () => ({}) }), setAttribute() {} });
  draft.value = 'include this in recap';
  await ctx.stopAndSummarizePdc();
  const last = requests.at(-1);
  assert.equal(last.final_recap, true);
  assert.equal(last.user_interventions.length, 9);
  assert.deepEqual(last.user_interventions[0], { id: 'condition-2', text: 'new' });
  assert.equal(last.user_interventions.at(-1).text, 'include this in recap');
  assert.ok(!JSON.stringify(last).includes('禁止夜班'));
  assert.equal(state.discussionStopped, true);
});

test('timeout, cancellation and a late response never append or clear a draft', async () => {
  for (const action of ['cancelPdcGenerationRequest', 'timeOut', 'newSession']) {
    const { ctx, draft, state } = client();
    let finish;
    ctx.reply = () => new Promise(resolve => { finish = resolve; });
    draft.value = condition(301);
    const operation = ctx.continuePdcPhase();
    if (action === 'newSession') ctx.pdcState = ctx.createPdcBaseState({ pdcSessionId: 'next' });
    else ctx[action]();
    finish(live());
    await operation;
    assert.equal(state.userInterventions.length, 0);
    assert.equal(state.pdcPhases.length, 1);
    assert.equal(state.pendingPhaseGuidance, condition(301));
    if (action === 'newSession') assert.equal(ctx.pdcState.pdcPhases.length, 0);
    else assert.equal(state.phaseMessage, action === 'timeOut' ? 'pdcGenerationTimeout' : 'pdcGenerationCancelled');
  }
});

test('192 KiB budget includes the full transcript and rejects excess without silently dropping conditions', async () => {
  const { ctx, draft, requests, state } = client();
  const conditions = [{ id: 'a', text: condition(4000) }];
  const transcript = '中'.repeat(24000) + ' end of statement';
  state.pdcPhases[0].dialogue = [{ speakerId: 'ethan-shen', text: transcript }];
  const encoded = ctx.serializePdcContext({ user_interventions: conditions });
  assert.ok(Buffer.byteLength(encoded) > 65536 && Buffer.byteLength(encoded) <= 192 * 1024);
  assert.equal(JSON.parse(encoded).discussion_history[0].dialogue[0].text, transcript);
  assert.deepEqual(JSON.parse(encoded).user_interventions, conditions);
  state.userInterventions = Array.from({ length: 46 }, (_, i) => ({ id: 'x' + i, text: condition(4000) }));
  draft.value = 'Keep draft';
  await ctx.stopAndSummarizePdc();
  assert.equal(requests.length, 0);
  assert.equal(state.finalRecapError, 'pdcContextTooLarge');
  assert.equal(draft.value, 'Keep draft');
  assert.equal(state.userInterventions.length, 46);
});
