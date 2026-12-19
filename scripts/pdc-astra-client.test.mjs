import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const functions = [
  't', 'escapeHtml', 'createPdcBaseState', 'createPdcSessionId', 'hasPdcSessionStateToClear', 'resetPdcSessionState',
  'replacePdcPilotUrl', 'clearPdcPrivateState', 'isPdcAstraRoute', 'acceptPdcAstraBill', 'refreshPdcAstraBill',
  'renderPdcAstraAccess', 'renderPdcAstraBill', 'initPdcPilotPage', 'renderPdcPilot', 'pdcShellTemplate', 'openPdcQuestionForm',
  'isCurrentPdcGeneration', 'cancelPdcGenerationRequest', 'fetchPdcGeneration', 'getPdcRequestErrorMessage',
  'isPdcPreparedResponse', 'startPdcExperience', 'continuePdcPhase', 'requestNextPdcPhase',
  'preparePdcGuidance', 'acceptPdcGuidance', 'serializePdcContext', 'getPdcPhases', 'isPdcPlaybackActive',
  'getPdcPhaseLabel', 'getNextPdcPhaseSpec', 'clampPdcIndex', 'requestPdcFinalRecap', 'stopAndSummarizePdc',
].map(name => source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^\\}', 'm'))[0]);
const uiText = source.match(/^const uiText = \{[\s\S]*?^\};/m)[0];
const question = 'Should the reading club try one event?';
const reply = (data, status = 200) => Response.json({ ok: status === 200, ...data }, { status });
const receipt = (meetingId = '', overrides = {}) => ({
  meetingId, budgetUsd: 10, spentUsd: 0.81, remainingUsd: 9.19, heldUsd: 0,
  meetingUsd: meetingId ? 0.28 : 0, meetingHeldUsd: 0, calls: meetingId ? 3 : 0,
  inputTokens: 12000, outputTokens: 4600, cachedTokens: 0, ...overrides,
});
const id = call => call.headers['X-PDC-Meeting-ID'];
const opening = call => reply({
  billing: receipt(id(call)), recap: { actualProvider: 'openai', councilRoom: {
    rounds: [{ roundNumber: 1, phaseType: 'A', dialogue: [{ text: 'Trial' }] }],
  } },
});

function client(search = '?astra=1&lang=zh') {
  const calls = [];
  const root = { innerHTML: '', replaceChildren() { this.innerHTML = ''; } };
  const ctx = vm.createContext({
    crypto, AbortController, AbortSignal, TextEncoder, URLSearchParams, currentLanguage: 'zh',
    pdcGenerationRequest: null, pdcGenerationTimeoutMs: 75000, setTimeout(fn) { ctx.timeOut = fn; }, clearTimeout() {},
    requestAnimationFrame() {}, window: { location: { pathname: '/toolbox/pdc/session', search } }, normalizeRoute: x => x,
    document: { querySelector: key => key === '[data-pdc-root]' ? root : key === '[data-pdc-question]' ? { value: question } : null },
    clearPdcWarmupTimer() {}, clearPdcPlaybackTimer() {}, beginPdcWarmup() {}, cancelPdcWarmup() {}, finishPdcWarmup() {},
    beginPdcPhasePlayback() { ctx.renderPdcPilot(); }, renderPdcCouncilRoom: () => 'Council',
    renderPdcReintroducedPerspective: () => '', renderPdcRecap: () => '<section>Final memo</section>',
    getPdcRosterPersonas: () => [], normalizePdcPhase: phase => phase, buildPdcCompactPhaseMemory: () => ({}),
    normalizePdcRecapSectionsForDisplay: x => x, normalizePdcReintroducedForDisplay: () => null,
    appendPdcMemberHistoryFromPhase() {}, applyPdcRosterUpdate() {},
    respond: () => reply({ billing: receipt() }),
    async fetch(url, options) {
      const call = { url, ...options };
      calls.push(call);
      return ctx.respond(call);
    },
  });
  vm.runInContext([uiText, ...functions, 'var pdcState = createPdcBaseState();'].join('\n'), ctx);
  return { ctx, root, calls };
}

test('a private link never grants access, starts a model or falls through to public PDC', async () => {
  for (const status of [401, 403, 503]) {
    const { ctx, root, calls } = client();
    ctx.respond = () => reply({ billing: receipt() }, status);
    await Promise.all([ctx.initPdcPilotPage(), ctx.initPdcPilotPage()]);
    await ctx.startPdcExperience();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/pdc/astra');
    assert.equal(calls[0].body, undefined);
    assert.equal(calls[0].credentials, 'same-origin');
    assert.equal(calls[0].cache, 'no-store');
    assert.doesNotMatch(root.innerHTML, /data-pdc-question|data-pdc-start|data-pdc-watch-demo|\$/);
    if (status !== 503) assert.match(root.innerHTML, /href="\/factory-review"/);
    ctx.respond = () => reply({ billing: receipt(crypto.randomUUID()) });
    await ctx.refreshPdcAstraBill();
    assert.match(root.innerHTML, /最近一场费用/);
    assert.match(root.innerHTML, /发送给 OpenAI/);
    assert.doesNotMatch(root.innerHTML, /免费向所有人开放|data-pdc-watch-demo/);
  }
});

test('all private stages use a stable meeting ID, separate request IDs and server-calculated costs', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  ctx.respond = opening;
  await ctx.startPdcExperience();
  ctx.respond = call => reply({ billing: receipt(id(call)), provider: 'openai', phase: { roundNumber: 1, phaseType: 'B', dialogue: [{ text: 'Vote' }] } });
  await ctx.continuePdcPhase();
  ctx.respond = call => reply({ billing: receipt(id(call), { meetingUsd: 0.3056784, spentUsd: 1.01, remainingUsd: 8.99 }), recap: { decisionFrame: 'Pilot' } });
  await ctx.stopAndSummarizePdc();
  assert.equal(ctx.pdcState.discussionStopped, true);
  assert.equal(calls.length, 4);
  const posts = calls.slice(1);
  assert.equal(new Set(posts.map(id)).size, 1);
  assert.match(id(posts[0]), /^[a-f0-9-]{36}$/);
  assert.equal(new Set(posts.map(call => call.headers['X-PDC-Request-ID'])).size, 3);
  for (const call of posts) {
    assert.equal(call.url, '/api/pdc/astra');
    assert.equal(call.credentials, 'same-origin');
    assert.equal(call.headers['X-MapKAI-Founder'], 'true');
    assert.equal(call.headers['Content-Type'], 'application/json');
    assert.equal(call.method, 'POST');
    assert.equal(JSON.parse(call.body).user_question, question);
    assert.doesNotMatch(call.body, /billing|meetingUsd|budgetUsd/);
  }
  for (const text of ['本场费用', '$0.3056784', '$1.01', '$8.99', '$10.00', 'Final memo', 'credit-grants']) {
    assert.ok(root.innerHTML.includes(text), text);
  }
  ctx.currentLanguage = 'en';
  ctx.renderPdcPilot();
  assert.match(root.innerHTML, /Trial balance/);
  ctx.openPdcQuestionForm();
  ctx.respond = opening;
  await ctx.startPdcExperience();
  assert.notEqual(id(calls.at(-1)), id(posts[0]));
});

test('charged errors, holds, cancellation, refresh, retries and exhausted budgets stay on the private service', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  ctx.respond = call => reply({ code: 'ASTRA_USAGE_PENDING', billing: receipt(id(call), {
    heldUsd: 0.35, meetingHeldUsd: 0.1, remainingUsd: 8.84,
  }) }, 503);
  await ctx.startPdcExperience();
  assert.match(root.innerHTML, /预留 \$0.35/);
  assert.match(root.innerHTML, /\$8.84/);
  assert.match(root.innerHTML, /调用费用待核实/);
  ctx.respond = call => new Promise((_, reject) => call.signal.addEventListener('abort', () => reject(call.signal.reason)));
  const pending = ctx.startPdcExperience();
  ctx.timeOut();
  await pending;
  assert.match(root.innerHTML, /账单可能有变化/);
  ctx.respond = call => reply({ billing: receipt(id(call)) });
  await ctx.refreshPdcAstraBill();
  assert.doesNotMatch(root.innerHTML, /账单可能有变化|预留/);
  ctx.respond = call => reply({ code: 'ASTRA_BUDGET_LIMIT', billing: receipt(id(call), { spentUsd: 10, remainingUsd: 0 }) }, 402);
  await ctx.startPdcExperience();
  assert.match(root.innerHTML, /data-pdc-start disabled/);
  assert.match(root.innerHTML, /剩余试用预算不足/);
  await ctx.startPdcExperience();
  assert.equal(calls.length, 5);
  assert.equal(new Set(calls.slice(1).map(id)).size, 1);
  assert.ok(calls.every(call => call.url === '/api/pdc/astra'));
});

test('expired access hides private data and returning to public PDC clears all founder state', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  ctx.respond = opening;
  await ctx.startPdcExperience();
  ctx.respond = () => reply({}, 401);
  await ctx.stopAndSummarizePdc();
  assert.doesNotMatch(root.innerHTML, /Council|本场费用|\$/);
  assert.match(root.innerHTML, /站主登录/);
  ctx.window.location.search = '?lang=zh';
  await ctx.initPdcPilotPage();
  assert.equal(ctx.pdcState.astra, null);
  assert.equal(ctx.pdcState.question, '');
  assert.match(root.innerHTML, /免费向所有人开放/);
  ctx.respond = () => reply({}, 503);
  await ctx.startPdcExperience();
  const last = calls.at(-1);
  assert.equal(last.url, '/api/pdc/start');
  assert.equal(last.credentials, 'omit');
  assert.deepEqual(Object.keys(last.headers), ['Content-Type']);
  assert.doesNotMatch(root.innerHTML, /Astra|站主登录|本场费用/);
});

test('a late private response cannot expose a bill after switching routes', async () => {
  const { ctx, root } = client();
  let finish;
  ctx.respond = () => new Promise(resolve => { finish = resolve; });
  const checking = ctx.initPdcPilotPage();
  ctx.window.location.search = '';
  await ctx.initPdcPilotPage();
  finish(reply({ billing: receipt() }));
  await checking;
  assert.doesNotMatch(root.innerHTML, /Astra|本场费用|\$/);
  assert.equal(ctx.pdcState.astra, null);
});

test('switching from a pending public opening to private mode never reuses the public council', async () => {
  const { ctx, root, calls } = client('');
  await ctx.initPdcPilotPage();
  let finish;
  ctx.respond = () => new Promise(resolve => { finish = resolve; });
  const starting = ctx.startPdcExperience();
  ctx.window.location.search = '?astra=1';
  ctx.respond = () => reply({ billing: receipt() });
  await ctx.initPdcPilotPage();
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].url, '/api/pdc/astra');
  finish(reply({ recap: { actualProvider: 'gemini', councilRoom: {} } }));
  await starting;
  assert.equal(ctx.pdcState.recap, null);
  assert.equal(ctx.pdcState.question, '');
  assert.match(root.innerHTML, /剩余试用预算/);
});

test('a session that expires during the recap can reauthenticate and refresh the same meeting', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  ctx.respond = opening;
  await ctx.startPdcExperience();
  ctx.respond = () => reply({}, 403);
  await ctx.stopAndSummarizePdc();
  assert.match(root.innerHTML, /站主登录/);
  ctx.respond = call => reply({ billing: receipt(id(call)) });
  await ctx.refreshPdcAstraBill();
  assert.equal(id(calls.at(-1)), id(calls[1]));
  assert.doesNotMatch(root.innerHTML, /重新核验/);
  assert.match(root.innerHTML, /本场费用/);
  assert.equal(ctx.pdcState.question, question);
  assert.equal(ctx.pdcState.discussionStopped, false);
});
