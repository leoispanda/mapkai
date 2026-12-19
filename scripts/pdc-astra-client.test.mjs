import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const functions = [
  't', 'escapeHtml', 'createPdcBaseState', 'createPdcSessionId', 'hasPdcSessionStateToClear', 'resetPdcSessionState',
  'replacePdcPilotUrl', 'clearPdcProviderState', 'createBrowserStorage', 'createPdcAstraState', 'pdcAstraReceiptHeaders', 'isPdcAstraRoute', 'acceptPdcAstraBill', 'refreshPdcAstraBill',
  'renderPdcAstraStatus', 'startPdcDemoMode', 'renderPdcDemoNotice', 'renderPdcAstraBill', 'initPdcPilotPage', 'renderPdcPilot', 'pdcShellTemplate', 'openPdcQuestionForm',
  'isCurrentPdcGeneration', 'cancelPdcGenerationRequest', 'fetchPdcGeneration', 'getPdcRequestErrorMessage',
  'isPdcPreparedResponse', 'startPdcExperience', 'continuePdcPhase', 'requestNextPdcPhase',
  'preparePdcGuidance', 'acceptPdcGuidance', 'serializePdcContext', 'getPdcPhases', 'isPdcPlaybackActive',
  'getPdcPhaseLabel', 'getNextPdcPhaseSpec', 'clampPdcIndex', 'requestPdcFinalRecap', 'stopAndSummarizePdc',
  'requestPdcAdvancedAudit', 'getPdcAuditSections', 'renderPdcAdvancedAudit', 'renderPdcAuditList',
  'normalizePdcDisplayText', 'normalizePdcDisplayList', 'normalizePdcRecapSectionsForDisplay', 'getPdcRecapSections',
  'normalizePdcPhase', 'createPdcMeetingMemory', 'renderPdcRecap', 'renderPdcCouncilRoom', 'getPdcContentLabel',
  'getGenericPdcProvenanceLabel', 'getPdcPlaybackForRound', 'renderPdcTranscriptNavigation', 'renderPdcPastPhase',
  'getPersonaInitials', 'renderPdcPlaybackStatus', 'renderPdcDialogue', 'renderPdcRelationLabel', 'renderPdcVotingLine',
  'renderPdcRoundSummary', 'renderPdcVotingSnapshot', 'renderPdcRoundOutcome', 'getPdcRoundPressureRows',
  'renderPdcPhaseGuidance', 'renderPdcRoundControls', 'renderPdcDemoRoundControls', 'getPdcRoleLabel', 'buildPdcTranscript',
  'beginPdcPhasePlayback', 'getPdcVisibleRecap',
].map(name => source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^\\}', 'm'))[0]);
const uiText = source.match(/^const uiText = \{[\s\S]*?^\};/m)[0];
const question = 'Should the reading club try one event?';
const reply = (data, status = 200) => Response.json({ ok: status === 200, ...data }, { status });
const receipt = (meetingId = '', overrides = {}) => ({
  meetingId, limitReached: false, resetAt: 1800000000, budgetUsd: 10, spentUsd: 0.81, remainingUsd: 9.19, heldUsd: 0,
  meetingUsd: meetingId ? 0.28 : 0, meetingHeldUsd: 0, calls: meetingId ? 3 : 0,
  inputTokens: 12000, outputTokens: 4600, cachedTokens: 0, ...overrides,
});
const id = call => call.headers['X-PDC-Meeting-ID'];
const opening = call => reply({
  billing: receipt(id(call)), recap: { actualProvider: 'openai', councilRoom: {
    rounds: [{ roundNumber: 1, phaseType: 'A', dialogue: [{ text: 'Trial' }] }],
  } },
});

function client(search = '?lang=zh', sessionStorage) {
  const calls = [];
  const root = { innerHTML: '', replaceChildren() { this.innerHTML = ''; } };
  const ctx = vm.createContext({
    sessionStorage, crypto, AbortController, AbortSignal, TextEncoder, URLSearchParams, currentLanguage: 'zh',
    pdcGenerationRequest: null, pdcGenerationTimeoutMs: 100000, pdcRecapSuggestedRound: 3, setTimeout(fn) { ctx.timeOut = fn; }, clearTimeout() {},
    requestAnimationFrame() {}, window: {
      location: { pathname: '/toolbox/pdc/session', search },
      history: { replaceState(_state, _title, url) { ctx.cleaned = url; } },
    }, normalizeRoute: x => x,
    goToRoute(path) { ctx.window.location.pathname = path; ctx.navigation = ctx.initPdcPilotPage(); },
    loadPdcDemoScript() {}, activePdcDemoScript: { topic: { en: 'Prepared example' } },
    createPdcDemoRecap: () => ({ councilRoom: { rounds: [], personas: [] } }), ensurePdcRosterState() {},
    document: { querySelector: key => key === '[data-pdc-root]' ? root : key === '[data-pdc-question]' ? { value: ctx.question || question } : null },
    clearPdcWarmupTimer() {}, clearPdcPlaybackTimer() {}, beginPdcWarmup() {}, cancelPdcWarmup() {}, finishPdcWarmup() {},
    appendPdcMemberHistoryFromPhases() {}, renderPdcReintroducedPerspective: () => '',
    getPdcRosterPersonas: () => [], normalizePdcReintroducedForDisplay: () => null,
    appendPdcMemberHistoryFromPhase() {}, applyPdcRosterUpdate() {},
    respond: () => reply({ billing: receipt() }),
    async fetch(url, options) {
      const call = { url, ...options };
      calls.push(call);
      return ctx.respond(call);
    },
  });
  vm.runInContext([uiText, ...functions, 'const browserSessionStorage = createBrowserStorage(() => sessionStorage); var pdcState = createPdcBaseState();'].join('\n'), ctx);
  return { ctx, root, calls };
}

test('anonymous page load only checks budget, handles errors and never starts a model', async () => {
  for (const status of [401, 403, 503]) {
    const { ctx, root, calls } = client();
    ctx.respond = () => reply({ billing: receipt() }, status);
    await Promise.all([ctx.initPdcPilotPage(), ctx.initPdcPilotPage()]);
    await ctx.startPdcExperience();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/pdc/astra');
    assert.equal(calls[0].body, undefined);
    assert.equal(calls[0].credentials, 'omit');
    assert.equal(calls[0].cache, 'no-store');
    assert.doesNotMatch(root.innerHTML, /data-pdc-question|data-pdc-start|\$/);
    assert.doesNotMatch(root.innerHTML, /factory-review|登录|站主/);
    assert.deepEqual(Object.keys(calls[0].headers), []);
    ctx.respond = () => reply({ billing: receipt(crypto.randomUUID()) });
    await ctx.refreshPdcAstraBill();
    assert.doesNotMatch(root.innerHTML, /上一场|本场费用/);
    ctx.respond = () => reply({ billing: receipt() });
    await ctx.refreshPdcAstraBill();
    assert.match(root.innerHTML, /全站今日剩余/);
    assert.match(root.innerHTML, /发送给 OpenAI/);
    assert.match(root.innerHTML, /data-pdc-watch-demo/);
  }
});

test('all Astra stages use stable receipt and meeting IDs, separate request IDs and server-calculated costs', async () => {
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
    assert.equal(call.credentials, 'omit');
    assert.equal(call.headers['X-MapKAI-Founder'], undefined);
    assert.equal(call.headers['X-PDC-Receipt-ID'], posts[0].headers['X-PDC-Receipt-ID']);
    assert.match(call.headers['X-PDC-Receipt-ID'], /^[a-f0-9-]{36}$/);
    assert.notEqual(call.headers['X-PDC-Receipt-ID'], id(call));
    assert.ok(!call.body.includes(call.headers['X-PDC-Receipt-ID']));
    assert.equal(call.headers['Content-Type'], 'application/json');
    assert.equal(call.method, 'POST');
    assert.equal(JSON.parse(call.body).user_question, question);
    assert.equal(JSON.parse(call.body).council_tier, 'advanced');
    assert.doesNotMatch(call.body, /billing|meetingUsd|budgetUsd/);
  }
  for (const text of ['本场费用', '$0.3056784', '$1.01', '$8.99', '$10.00', 'Pilot', '全站今日已用', '全站今日剩余', 'UTC 00:00', '全站所有人每天共享']) {
    assert.ok(root.innerHTML.includes(text), text);
  }
  ctx.currentLanguage = 'en';
  ctx.renderPdcPilot();
  assert.match(root.innerHTML, /Left today · sitewide/);
  ctx.respond = call => reply({ billing: receipt(id(call)) });
  await ctx.openPdcQuestionForm();
  assert.match(root.innerHTML, /Your last meeting/);
  ctx.respond = opening;
  await ctx.startPdcExperience();
  assert.notEqual(id(calls.at(-1)), id(posts[0]));
  assert.notEqual(calls.at(-1).headers['X-PDC-Receipt-ID'], posts[0].headers['X-PDC-Receipt-ID']);
});

test('charged errors, holds, cancellation, refresh, retries and exhausted budgets stay on Astra', async () => {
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
  ctx.respond = call => reply({ code: 'ASTRA_BUDGET_LIMIT', billing: receipt(id(call), { spentUsd: 9.91, remainingUsd: 0.09 }) }, 402);
  await ctx.startPdcExperience();
  assert.match(root.innerHTML, /data-pdc-start disabled/);
  assert.equal(root.innerHTML.match(/今天已经到了限额了/g)?.length, 1);
  await ctx.startPdcExperience();
  assert.equal(calls.length, 5);
  assert.equal(new Set(calls.slice(1).map(id)).size, 1);
  assert.ok(calls.every(call => call.url === '/api/pdc/astra'));
});

test('ordinary, legacy and subject links enter Astra without switching providers or autosending a question', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(html.match(/data-pdc-open-council/g)?.length, 1);
  assert.doesNotMatch(html + source, /data-pdc-astra-entry|\/api\/pdc\/start|renderPdcProviderLink|astraGemini/);
  for (const search of ['', '?lang=zh', '?astra=1&lang=zh', '?astra=0', '?pass=abc&founderPreview=1&lang=zh']) {
    const { ctx, root, calls } = client(search);
    ctx.window.location.hash = '#subject';
    ctx.MapKAISubjectPractice = { fromHash: hash => hash === '#subject' ? question : '' };
    await ctx.initPdcPilotPage();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body, undefined);
    assert.ok(root.innerHTML.includes(question));
    assert.match(root.innerHTML, /GPT-6.3 Astra/);
    assert.doesNotMatch(root.innerHTML, /Gemini|站主登录/);
    if (search.includes('pass')) assert.equal(ctx.cleaned, '/toolbox/pdc/session?lang=zh#subject');
    ctx.respond = opening;
    await ctx.startPdcExperience();
    assert.deepEqual(calls.map(call => call.url), ['/api/pdc/astra', '/api/pdc/astra']);
    assert.equal(JSON.parse(calls.at(-1).body).mode_id, 'personal');
  }
});

test('the single live entry opens the question form with budget, while a demo remains fully prepared', async () => {
  const { ctx, root, calls } = client();
  ctx.window.location.pathname = '/toolbox/pdc';
  await ctx.startPdcDemoMode();
  await ctx.navigation;
  assert.equal(ctx.pdcState.demoMode, true);
  assert.equal(ctx.pdcState.astra, null);
  assert.match(root.innerHTML, /准备好的案例/);
  await ctx.startPdcExperience();
  await ctx.continuePdcPhase();
  await ctx.stopAndSummarizePdc();
  assert.equal(calls.length, 0);
  await ctx.openPdcQuestionForm();
  assert.equal(ctx.pdcState.demoMode, false);
  assert.equal(ctx.pdcState.question, '');
  assert.match(root.innerHTML, /全站今日剩余/);
  assert.equal(calls.length, 1);
  ctx.clearPdcProviderState();
  ctx.window.location.pathname = '/toolbox/pdc';
  ctx.openPdcQuestionForm();
  await ctx.navigation;
  assert.match(root.innerHTML, /data-pdc-start/);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url === '/api/pdc/astra' && !call.body));
});

test('a late budget response cannot overwrite a prepared demo or another route', async () => {
  for (const demo of [true, false]) {
    const { ctx, root } = client();
    let finish;
    ctx.respond = () => new Promise(resolve => { finish = resolve; });
    const checking = ctx.initPdcPilotPage();
    if (demo) await ctx.startPdcDemoMode();
    else {
      ctx.window.location.pathname = '/';
      ctx.clearPdcProviderState();
    }
    finish(reply({ billing: receipt() }));
    await checking;
    assert.doesNotMatch(root.innerHTML, /本场费用|\$/);
    assert.equal(ctx.pdcState.astra, null);
    assert.equal(ctx.pdcState.demoMode, demo);
  }
});

test('a cancelled opening cannot restore meeting details after leaving and returning', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  let finish;
  ctx.respond = () => new Promise(resolve => { finish = resolve; });
  const starting = ctx.startPdcExperience();
  ctx.clearPdcProviderState();
  ctx.respond = call => reply({ billing: receipt(id(call)) });
  await ctx.initPdcPilotPage();
  assert.equal(calls[1].signal.aborted, true);
  assert.equal(calls[2].url, '/api/pdc/astra');
  finish(opening(calls[1]));
  await starting;
  assert.equal(ctx.pdcState.recap, null);
  assert.equal(ctx.pdcState.question, '');
  assert.match(root.innerHTML, /全站今日剩余/);
});

test('only the two random IDs persist in this tab, and a fresh tab asks for site totals only', async () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const page = client(undefined, storage);
  await page.ctx.initPdcPilotPage();
  page.ctx.respond = opening;
  await page.ctx.startPdcExperience();
  const post = page.calls[1];
  assert.equal(values.size, 1);
  assert.deepEqual(JSON.parse([...values.values()][0]), { meetingId: id(post), receiptId: post.headers['X-PDC-Receipt-ID'] });
  const reload = client(undefined, storage);
  reload.ctx.respond = call => reply({ billing: receipt(id(call)) });
  await reload.ctx.initPdcPilotPage();
  assert.equal(id(reload.calls[0]), id(post));
  assert.equal(reload.calls[0].headers['X-PDC-Receipt-ID'], post.headers['X-PDC-Receipt-ID']);
  assert.equal(reload.calls[0].url, '/api/pdc/astra');
  assert.match(reload.root.innerHTML, /我的上一场费用/);
  const fresh = client();
  await fresh.ctx.initPdcPilotPage();
  assert.deepEqual(Object.keys(fresh.calls[0].headers), []);
  assert.doesNotMatch(fresh.root.innerHTML, /我的上一场费用/);
});

test('today’s limit blocks paid actions until a successful budget refresh', async () => {
  for (const [remainingUsd, limitReached] of [[0, false], [0.001, true]]) {
    const { ctx, root, calls } = client();
    ctx.respond = () => reply({ billing: receipt('', { remainingUsd, limitReached }) });
    await ctx.initPdcPilotPage();
    assert.match(root.innerHTML, /今天已经到了限额了/);
    assert.match(root.innerHTML, /data-pdc-start disabled/);
    await ctx.startPdcExperience();
    assert.equal(calls.length, 1);
    ctx.respond = () => reply({ billing: receipt('', { remainingUsd: 10, spentUsd: 0, resetAt: 1800086400 }) });
    await ctx.refreshPdcAstraBill();
    assert.doesNotMatch(root.innerHTML, /今天已经到了限额了|data-pdc-start disabled/);
    ctx.respond = opening;
    await ctx.startPdcExperience();
    assert.equal(calls.at(-1).method, 'POST');
  }
});

test('business mode keeps all statements, paragraphs, targets and votes through repeated PK rounds, summary and review', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  assert.match(root.innerHTML, /value="personal" checked/);
  assert.match(root.innerHTML, /value="company"/);
  ctx.pdcState.selectedMode = 'company';
  ctx.question = '甲'.repeat(8001);
  await ctx.startPdcExperience();
  assert.equal(calls.length, 1);
  assert.ok(root.innerHTML.includes(ctx.question));
  assert.match(root.innerHTML, /8,000/);
  ctx.question = '甲'.repeat(8000);
  const statement = 'A <script>1</script>\n\n' + '第一段\n第二段\n\n'.repeat(120);
  const first = { speakerId: 'aa', text: statement };
  const phases = [{ roundNumber: 1, phaseType: 'A', dialogue: [first], summary: '开场\n\n评述' }];
  ctx.respond = call => reply({
    billing: receipt(id(call)), recap: { actualProvider: 'openai', councilRoom: {
      rounds: [{ ...phases[0], blueWhaleSummary: { text: phases[0].summary } }],
    } },
  });
  await ctx.startPdcExperience();
  assert.match(root.innerHTML, /A &lt;script&gt;1&lt;\/script&gt;\n\n第一段\n第二段/);
  assert.doesNotMatch(root.innerHTML, /<script>/);
  ctx.pdcState.activeRosterIds = ['aa', 'bb', 'cc', 'dd'];
  ctx.pdcState.pendingPhaseGuidance = 'old condition';
  const contributionVote = { targetSpeakerId: 'cc', reason: 'Reason\n\nfor support' };
  const concernVote = { targetSpeakerId: 'aa', reason: 'Complete concern' };
  const tie = { runoffIds: ['aa', 'bb'] };
  for (const [phaseType, text, voteSummary] of [['B', 'Rebuttal', tie], ['PK', 'Defense 1', tie], ['PK', 'Defense 2', {}], ['A', 'Reply', null]]) {
    const roundNumber = phaseType === 'A' ? 2 : 1;
    const line = { speakerId: 'bb', targetSpeakerId: 'aa', text };
    if (phaseType !== 'A') line.concernVote = concernVote;
    if (phaseType === 'B') line.contributionVote = contributionVote;
    const phase = { phaseType, roundNumber, dialogue: [line], summary: 'Summary of ' + text };
    ctx.respond = call => reply({ billing: receipt(id(call)), provider: 'openai', phase: {
      ...phase, voteSummary, blueWhaleSummary: { text: phase.summary }, contentDiagnostics: { tag: 'internal' },
    } });
    await ctx.continuePdcPhase();
    const body = JSON.parse(calls.at(-1).body);
    assert.equal(body.phase_type, phaseType);
    assert.equal(body.round_number, roundNumber);
    assert.deepEqual(body.discussion_history, phases);
    phases.push(phase);
    if (voteSummary === tie) assert.match(root.innerHTML, /平票对质与复投/);
    if (phaseType === 'PK') {
      const current = root.innerHTML.split('data-pdc-round="' + (phases.length - 1) + '"').at(-1);
      assert.match(current, /Complete concern/);
      assert.doesNotMatch(current, /贡献票|Reason for support/);
    }
    ctx.pdcState.userInterventions = [{ id: 'keep', text: 'keep me' }];
  }
  assert.notEqual(ctx.pdcState.pdcPhases[2].id, ctx.pdcState.pdcPhases[3].id);
  for (const text of ['Rebuttal', 'Defense 1', 'Defense 2', 'Reply', '开场\n\n评述', 'Reason\n\nfor support']) {
    assert.ok(root.innerHTML.includes(text), text);
  }
  const recap = {
    decisionFrame: 'Frame', coreTension: 'Tension', councilHighlights: ['Good'], debateSnapshot: 'Debate',
    condensedReview: 'Review', finalRecommendation: 'First\n\nSecond', nextActions: ['Do'], whatNotToDo: ['Avoid'], reflectionNote: 'Check',
  };
  ctx.respond = call => reply({ recap: { ...recap, privateData: 'internal' }, blueWhaleFinalNote: 'Closing note', billing: receipt(id(call)) });
  await ctx.stopAndSummarizePdc();
  assert.match(root.innerHTML, /额外计费/);
  assert.equal(calls.length, 7);
  let deliver;
  ctx.respond = call => new Promise(resolve => { deliver = () => resolve(reply({
    audit: { verdict: '<safe>', strongestObjection: 'No support', assumptions: ['Test'], missingEvidence: ['Unknown'],
      reversalConditions: ['Counterexample'], nextActions: ['Verify'] }, billing: receipt(id(call), { meetingUsd: 0.63 }),
  })); });
  const pending = ctx.requestPdcAdvancedAudit();
  await ctx.requestPdcAdvancedAudit();
  assert.equal(calls.length, 8);
  deliver();
  await pending;
  await ctx.requestPdcAdvancedAudit();
  assert.equal(calls.length, 8);
  for (const call of calls.slice(1)) {
    const payload = JSON.parse(call.body);
    assert.equal(payload.mode_id, 'company');
    assert.equal(payload.user_question, ctx.question);
    assert.equal(payload.council_tier, 'advanced');
    assert.doesNotMatch(call.body, /meeting_memory|latest_phase|previous_summary|internal/);
    if (payload.final_recap || payload.advanced_final_audit) {
      assert.deepEqual(payload.discussion_history, phases);
      assert.deepEqual(payload.user_interventions, [{ id: 'keep', text: 'keep me' }]);
      assert.doesNotMatch(call.body, /old condition/);
    }
  }
  const review = JSON.parse(calls.at(-1).body);
  assert.equal(review.advanced_final_audit, true);
  assert.deepEqual(review.final_recap_data, recap);
  assert.equal(review.blue_whale_final_note, 'Closing note');
  assert.match(root.innerHTML, /&lt;safe&gt;/);
  assert.match(root.innerHTML, /\$0.63/);
  assert.doesNotMatch(root.innerHTML, /data-pdc-audit/);
  const full = ctx.buildPdcTranscript();
  for (const text of [ctx.question, statement, 'Defense 1', 'Defense 2', 'First\n\nSecond', '<safe>', 'Verify', 'Closing note']) assert.ok(full.includes(text));
  assert.doesNotMatch(full, /old condition|internal/);
  ctx.currentLanguage = 'en';
  ctx.renderPdcPilot();
  assert.match(root.innerHTML, /Runoff debate &amp; revote/);
  assert.match(root.innerHTML, /Deep review/);
});

test('long meetings warn before the recap stops fitting, retaining every turn for export', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  ctx.respond = opening;
  await ctx.startPdcExperience();
  const line = ctx.pdcState.pdcPhases[0].dialogue[0];
  line.text = '中'.repeat(45000);
  ctx.renderPdcPilot();
  assert.match(root.innerHTML, /建议现在总结/);
  assert.ok(JSON.parse(ctx.serializePdcContext({ final_recap: true })).discussion_history[0].dialogue[0].text === line.text);
  line.text += '文'.repeat(22000) + '最后一句';
  await ctx.stopAndSummarizePdc();
  assert.equal(calls.length, 2);
  assert.match(root.innerHTML, /192 KiB/);
  assert.ok(ctx.buildPdcTranscript().includes(line.text));
});

test('manual review blocks early, exhausted and demo calls and allows a billed failure to retry', async () => {
  const { ctx, root, calls } = client();
  await ctx.initPdcPilotPage();
  ctx.respond = opening;
  await ctx.startPdcExperience();
  await ctx.requestPdcAdvancedAudit();
  assert.equal(calls.length, 2);
  ctx.respond = call => reply({ recap: { decisionFrame: 'Original recap' }, billing: receipt(id(call)) });
  await ctx.stopAndSummarizePdc();
  ctx.respond = call => reply({ code: 'ASTRA_CONTEXT_LIMIT', billing: receipt(id(call), { meetingUsd: 0.59 }) }, 413);
  await ctx.requestPdcAdvancedAudit();
  assert.match(root.innerHTML, /192 KiB/);
  assert.match(root.innerHTML, /重试深度复核/);
  assert.match(root.innerHTML, /\$0.59/);
  ctx.respond = call => reply({ code: 'ASTRA_BUDGET_LIMIT', billing: receipt(id(call), { limitReached: true }) }, 402);
  await ctx.requestPdcAdvancedAudit();
  await ctx.requestPdcAdvancedAudit();
  assert.equal(calls.length, 5);
  assert.match(root.innerHTML, /Original recap/);
  assert.match(root.innerHTML, /data-pdc-audit disabled/);
  assert.match(root.innerHTML, /今天已经到了限额了/);
  await ctx.startPdcDemoMode();
  await ctx.requestPdcAdvancedAudit();
  assert.equal(calls.length, 5);
  assert.doesNotMatch(root.innerHTML, /data-pdc-audit/);
});
