import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { onRequest as astra } from '../functions/api/pdc/astra.js';
import { astraLedger } from '../functions/api/pdc/astra-billing.js';
import { onRequest as retiredPdc, runCouncilRequest } from '../functions/api/pdc/start.js';
import { resolveSessionRoster } from '../functions/api/pdc/pdc-service.js';

const origin = 'https://www.mapkai.com';
const model = 'gpt-6.3-astra';
const question = 'Should two volunteers host a pilot reading group or meet every Saturday?';
const condition = 'Each volunteer has only three hours per week.';
const roster = resolveSessionRoster({ modeId: 'personal' });
const phase = {
  visibleStatements: roster.map(({ id }, i) => ({
    speakerId: id, statementType: 'response', targetSpeakerId: roster[(i + 1) % roster.length].id,
    text: `Test the plan with ${i + 1} readers before committing to weekly meetings.`,
  })),
  blueWhaleSummary: { text: 'Start with one pilot.', whatChanged: 'Scope', coreTension: 'Time', strongestSignal: 'Staffing', nextRoundFocus: 'Demand' },
  meetingMemoryPatch: {
    decisionFrame: 'Pilot', coreTension: 'Time', strongestArguments: [], risksToWatch: [],
    opportunitiesToKeep: [], emotionalSignals: [], openQuestions: [], nextRoundFocus: 'Demand',
  },
  memberHistoryPatch: roster.map(({ id }) => ({
    speakerId: id, roundLabel: '1', phaseLabel: 'A', stance: 'Try a pilot', stanceShift: 'Low cost',
    historyNote: 'Overtime risk', visibleStatementId: null, challengedSpeakerId: null,
    challengedBySpeakerIds: [], contributionVoteGiven: null, concernVoteGiven: null,
  })),
};
const vote = { ...phase, memberHistoryPatch: phase.memberHistoryPatch.map((row, i) => ({
  ...row, phaseLabel: 'B', contributionVoteGiven: roster[(i + 1) % roster.length].id,
  concernVoteGiven: roster[(i + 2) % roster.length].id,
})) };
const final = {
  finalReintroducedPerspective: { speakerId: '', speakerName: '', speakerChineseName: '', role: '', reasonForReintroduction: '', finalReflection: '' },
  recap: {
    decisionFrame: 'Pilot', coreTension: 'Time', councilHighlights: [], debateSnapshot: 'Costs',
    condensedReview: 'Review hours', finalRecommendation: 'Run one pilot', nextActions: ['Check availability'],
    whatNotToDo: [], reflectionNote: 'Allow for delays',
  },
  blueWhaleFinalNote: 'Check the time budget.',
};

// 1,500 normal + 500 cached + 400 short writes + 100 long writes + 2,000 output.
// The 150 reasoning tokens are already part of the 2,000 output tokens.
const usage = {
  input_tokens: 2500, output_tokens: 2000, total_tokens: 4500,
  input_tokens_details: {
    cached_tokens: 500, cache_write_tokens: 500,
    cache_write_tokens_details: { ttl_30m_tokens: 400, ttl_12h_tokens: 100 },
  },
  output_tokens_details: { reasoning_tokens: 150 },
};
const perCall = 0.0982;
function response(data, extra = {}) {
  return Response.json({
    id: 'resp_' + crypto.randomUUID(), object: 'response', status: 'completed', model, usage,
    output: [{ type: 'reasoning', summary: [] }, { type: 'message', role: 'assistant',
      content: [{ type: 'output_text', annotations: [], text: JSON.stringify(data) }] }],
    ...extra,
  });
}

async function fixture(t, ...replies) {
  const db = sqliteBinding();
  t.after(() => db.sqlite.close());
  const env = {
    MAPKAI_DB: db,
    openai_free_credit_key: 'sk-' + 'synthetic-new-' + crypto.randomUUID(),
    OPENAI_API_KEY: 'synthetic-legacy', GEMINI_API_KEY: 'synthetic-gemini',
    PDC_OPENAI_PHASE_MODEL: 'ignore-legacy-phase', PDC_OPENAI_FINAL_MODEL: 'ignore-legacy-final',
  };
  const meeting = crypto.randomUUID();
  const receipt = crypto.randomUUID();
  const calls = [], logs = [];
  t.mock.method(console, 'warn', (...args) => logs.push(args));
  t.mock.method(console, 'error', (...args) => logs.push(args));
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), body: init.body ? JSON.parse(init.body) : null, redirect: init.redirect });
    const reply = replies.shift();
    return typeof reply === 'function' ? reply() : reply;
  });
  async function send({ method = 'POST', headers = {}, body = {}, handler = astra, host = origin } = {}) {
    const get = method === 'GET';
    // Same-origin browser GETs do not always include an Origin header.
    const defaults = get ? {} : {
      Origin: host,
      'Content-Type': 'application/json', 'X-PDC-Meeting-ID': meeting,
      'X-PDC-Request-ID': crypto.randomUUID(), 'X-PDC-Receipt-ID': receipt,
    };
    const requestHeaders = new Headers({ 'Sec-Fetch-Site': 'same-origin', ...defaults });
    for (const [name, value] of Object.entries(headers)) {
      if (value === null) requestHeaders.delete(name);
      else requestHeaders.set(name, value);
    }
    const request = new Request(host + (handler === astra ? '/api/pdc/astra' : '/api/pdc/start'), {
      method, headers: requestHeaders,
      body: get ? undefined : JSON.stringify({ user_question: question, ...body }),
    });
    const result = await handler({ request, env });
    assert.match(result.headers.get('Cache-Control') || '', /no-store/);
    const data = await result.json();
    const requestedReceipt = request.headers.get('X-PDC-Receipt-ID');
    for (const secret of [env.OPENAI_API_KEY, env.GEMINI_API_KEY, env.openai_free_credit_key, requestedReceipt].filter(Boolean)) {
      assert.ok(!JSON.stringify([data, logs, calls.map(c => c.body)]).includes(secret));
    }
    return { status: result.status, data };
  }
  async function balance(id, receiptId = receipt) {
    const { status, data } = await send({ method: 'GET', headers: id ? {
      'X-PDC-Meeting-ID': id, 'X-PDC-Receipt-ID': receiptId,
    } : {} });
    assert.equal(status, 200);
    return data.billing;
  }
  return { env, meeting, receipt, calls, send, balance };
}

function expectAmounts(billing, meetingId, calls, total = calls) {
  assert.equal(billing.meetingId, meetingId);
  assert.equal(billing.calls, calls);
  assert.equal(billing.budgetUsd, 10);
  assert.equal(billing.resetAt, (Math.floor(Date.now() / 86400000) + 1) * 86400);
  assert.equal(billing.limitReached, false);
  assert.equal(billing.heldUsd, 0);
  assert.equal(billing.meetingHeldUsd, 0);
  assert.equal(billing.inputTokens, calls * usage.input_tokens);
  assert.equal(billing.outputTokens, calls * usage.output_tokens);
  assert.equal(billing.cachedTokens, calls * usage.input_tokens_details.cached_tokens);
  for (const [field, expected] of Object.entries({
    meetingUsd: perCall * calls, spentUsd: perCall * total, remainingUsd: 10 - perCall * total,
  })) {
    assert.equal(typeof billing[field], 'number');
    assert.ok(Math.abs(billing[field] - expected) < 1e-8, `${field}: ${billing[field]} vs ${expected}`);
  }
}

test('Astra needs no account but rejects cross-origin requests and POSTs without an Origin', async t => {
  const { send, calls, balance } = await fixture(t);
  expectAmounts(await balance(), '', 0);
  for (const method of ['GET', 'POST']) {
    for (const headers of [
      { Origin: 'https://foreign.invalid' }, { 'Sec-Fetch-Site': 'cross-site' },
    ]) {
      const { status, data } = await send({ method, headers });
      assert.equal(status, 403);
      assert.equal(data.billing, undefined);
    }
  }
  assert.equal((await send({ headers: { Origin: null } })).status, 403);
  assert.equal(calls.length, 0);
});

test('a same-origin preview cannot invoke Astra or retrieve receipts', async t => {
  const { send, calls } = await fixture(t);
  const host = 'https://preview.mapkai.pages.dev';
  for (const method of ['GET', 'POST']) {
    const result = await send({ method, host });
    assert.equal(result.status, 403);
    assert.equal(result.data.billing, undefined);
  }
  assert.equal(calls.length, 0);
});

test('the 192 KiB body limit applies to UTF-8 bytes before any model reservation', async t => {
  const { send, calls, balance } = await fixture(t);
  const result = await send({ body: { previous_summary: '中'.repeat(66000) } });
  assert.equal(result.status, 413);
  assert.equal(result.data.code, 'BODY_TOO_LARGE');
  assert.equal(calls.length, 0);
  assert.equal((await balance()).remainingUsd, 10);
});

test('Astra requires paired IDs and cannot use a legacy key when the dedicated key is unavailable', async t => {
  const { env, send, calls, meeting } = await fixture(t);
  for (const name of ['X-PDC-Meeting-ID', 'X-PDC-Request-ID', 'X-PDC-Receipt-ID']) {
    for (const value of [null, 'not-a-uuid']) assert.equal((await send({ headers: { [name]: value } })).status, 400);
  }
  for (const receipt of [null, 'invalid']) {
    const result = await send({ method: 'GET', headers: { 'X-PDC-Meeting-ID': meeting, 'X-PDC-Receipt-ID': receipt } });
    assert.equal(result.status, 400);
    assert.equal(result.data.billing, undefined);
  }
  assert.equal((await send({ method: 'GET', headers: { 'X-PDC-Receipt-ID': crypto.randomUUID() } })).status, 400);
  delete env.openai_free_credit_key;
  assert.equal((await send()).status, 503);
  assert.equal(calls.length, 0);
});

test('old PDC clients cannot start, continue or summarize a meeting outside the Astra budget', async t => {
  const { calls, send, balance } = await fixture(t);
  const legacy = { 'X-PDC-Meeting-ID': null, 'X-PDC-Request-ID': null, 'X-PDC-Receipt-ID': null };
  for (const body of [{}, { continue_phase: true }, { final_recap: true }, { provider: 'gemini' }]) {
    const { status, data } = await send({ handler: retiredPdc, headers: legacy, body });
    assert.equal(status, 410);
    assert.equal(data.code, 'PDC_RETIRED');
    assert.equal(data.billing, undefined);
  }
  const override = await send({ handler: retiredPdc, body: { provider: 'openai', model, founder_preview: true } });
  assert.equal(override.status, 410);
  assert.equal(calls.length, 0);
  assert.equal((await balance()).remainingUsd, 10);
});

test('diagnostic credentials alone cannot generate a live meeting without the budgeted Astra callback', async t => {
  const { calls, env } = await fixture(t);
  for (const body of [{}, { continue_phase: true }, { final_recap: true }]) {
    const request = new Request(origin + '/api/pdc/astra', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_question: question, ...body }),
    });
    const result = await runCouncilRequest(request, env);
    assert.equal(result.status, 503);
    assert.equal((await result.json()).code, 'MODEL_NOT_CONFIGURED');
  }
  assert.equal(calls.length, 0);
});

test('Astra bills the opening, vote and recap once each, with separate meeting and daily totals', async t => {
  const { send, env, meeting, balance, calls } = await fixture(t, response(phase), response(vote), response(final), response(phase));
  const first = await send({ body: { provider: 'gemini', model: 'ignored', budgetUsd: 1000 } });
  assert.equal(first.status, 200);
  assert.equal(first.data.recap.actualProvider, 'openai');
  expectAmounts(first.data.billing, meeting, 1);
  const opening = first.data.recap.councilRoom.rounds[0];
  const next = await send({ body: {
    continue_phase: true, phase_type: 'B', previous_summary: opening.blueWhaleSummary.text, user_intervention: condition,
  } });
  assert.equal(next.status, 200);
  assert.ok(next.data.phase.dialogue.every(row => row.contributionVote && row.concernVote));
  expectAmounts(next.data.billing, meeting, 2);
  const summary = await send({ body: { final_recap: true, latest_phase: next.data.phase, user_interventions: [condition] } });
  assert.equal(summary.status, 200);
  assert.equal(summary.data.recap.finalRecommendation, final.recap.finalRecommendation);
  expectAmounts(summary.data.billing, meeting, 3);
  expectAmounts(await balance(meeting), meeting, 3);
  const secondId = crypto.randomUUID();
  const second = await send({ headers: { 'X-PDC-Meeting-ID': secondId } });
  expectAmounts(second.data.billing, secondId, 1, 4);
  expectAmounts(await balance(meeting), meeting, 3, 4);
  expectAmounts(await balance(secondId), secondId, 1, 4);
  expectAmounts(await balance(), '', 0, 4);
  assert.equal(calls.length, 4);
  for (const [i, { url, headers, body, redirect }] of calls.entries()) {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(redirect, 'manual');
    assert.equal(headers.get('Authorization'), 'Bearer ' + env.openai_free_credit_key);
    assert.equal(headers.has('x-goog-api-key'), false);
    assert.equal(body.model, model);
    assert.equal(body.store, false);
    assert.equal(body.max_output_tokens, 16000);
    assert.equal(body.reasoning.effort, 'high');
    assert.equal(body.text.format.strict, true);
    assert.equal(body.text.format.name, i === 2 ? 'pdc_final_recap' : 'pdc_phase_dialogue');
    assert.ok(body.input.includes(question));
    if (i === 1 || i === 2) assert.ok(body.input.includes(condition));
  }
});

test('a receipt is scoped to the meeting and the private receipt ID, even across two visitors using the same meeting ID', async t => {
  const { env, meeting, receipt, send, calls, balance } = await fixture(t, response(phase), response(phase));
  const otherReceipt = crypto.randomUUID();
  assert.equal((await send()).status, 200);
  expectAmounts(await balance(), '', 0, 1);
  expectAmounts(await balance(meeting, otherReceipt), meeting, 0, 1);
  const other = await send({ headers: { 'X-PDC-Receipt-ID': otherReceipt } });
  assert.equal(other.status, 200);
  expectAmounts(other.data.billing, meeting, 1, 2);
  expectAmounts(await balance(meeting, receipt), meeting, 1, 2);
  expectAmounts(await balance(meeting, otherReceipt), meeting, 1, 2);
  expectAmounts(await balance(), '', 0, 2);
  const stored = env.MAPKAI_DB.sqlite.prepare('SELECT * FROM pdc_astra_calls').all();
  assert.equal(stored.length, 2);
  assert.notEqual(stored[0].meeting_id, stored[1].meeting_id);
  for (const row of stored) {
    assert.match(row.meeting_id, /^[0-9a-f]{64}$/);
    for (const secret of [meeting, receipt, otherReceipt, question]) assert.ok(!JSON.stringify(row).includes(secret));
  }
  assert.equal(calls.length, 2);
});

test('the same request UUID cannot charge twice', async t => {
  const { send, calls, balance, meeting } = await fixture(t, response(phase));
  const headers = { 'X-PDC-Request-ID': crypto.randomUUID() };
  assert.equal((await send({ headers })).status, 200);
  assert.equal((await send({ headers })).status, 409);
  assert.equal(calls.length, 1);
  expectAmounts(await balance(meeting), meeting, 1);
});

test('a meeting spanning UTC midnight retains its own cost while the public allowance resets', async t => {
  const { env, meeting, send, balance } = await fixture(t, response(phase), response(final));
  const opening = await send();
  expectAmounts(opening.data.billing, meeting, 1);
  env.MAPKAI_DB.sqlite.exec("UPDATE pdc_astra_calls SET created_at = unixepoch('now','start of day') - 1");
  expectAmounts(await balance(), '', 0);
  expectAmounts(await balance(meeting), meeting, 1, 0);
  const summary = await send({ body: { final_recap: true, latest_phase: opening.data.recap.councilRoom.rounds[0] } });
  assert.equal(summary.status, 200);
  expectAmounts(summary.data.billing, meeting, 2, 1);
  expectAmounts(await balance(), '', 0, 1);
});

test('a different visitor cannot bypass the shared UTC budget or trigger fallback after the budget check', async t => {
  const { env, send, calls, balance } = await fixture(t);
  const ledger = await astraLedger(env.MAPKAI_DB, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID());
  // Four unconfirmed requests hold most of the allowance. No need for a live API call.
  for (let i = 0; i < 4; i++) await ledger.reserve('x'.repeat(213000), 8000);
  const before = await balance();
  assert.ok(before.remainingUsd > 0 && before.remainingUsd < 0.1);
  const { status, data } = await send({ body: { budgetUsd: 99, remainingUsd: 99 } });
  assert.equal(status, 402);
  assert.equal(data.code, 'ASTRA_BUDGET_LIMIT');
  assert.equal(data.message, '今天已经到了限额了');
  assert.equal(data.billing.limitReached, true);
  assert.equal((await balance()).remainingUsd, before.remainingUsd);
  assert.equal(env.MAPKAI_DB.sqlite.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='gemini_usage'").get().n, 0);
  assert.equal(calls.length, 0);
});

test('refusal still counts reported usage and never falls back to another provider', async t => {
  const refusal = response(null, { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'Declined' }] }] });
  const { send, calls, balance, meeting } = await fixture(t, refusal);
  const { status, data } = await send();
  assert.equal(status, 422);
  assert.equal(data.code, 'MODEL_BLOCKED');
  assert.equal(data.retryable, false);
  assert.equal(calls.length, 1);
  expectAmounts(await balance(meeting), meeting, 1);
});

test('a confirmed credit rejection releases its hold without a second request or a fallback', async t => {
  const exhausted = Response.json({ error: { code: 'credit_balance_exhausted' } }, { status: 429 });
  const { send, calls, balance, meeting } = await fixture(t, exhausted);
  const { status, data } = await send();
  assert.equal(status, 429);
  assert.equal(data.code, 'ASTRA_QUOTA');
  assert.equal(calls.length, 1);
  expectAmounts(data.billing, meeting, 0);
  expectAmounts(await balance(meeting), meeting, 0);
});

test('an incomplete generation is billed even without visible text and is never shown as a successful meeting', async t => {
  const incomplete = response(null, { status: 'incomplete', output: [], incomplete_details: { reason: 'max_output_tokens' } });
  const { send, calls, balance, meeting } = await fixture(t, incomplete);
  const { status, data } = await send();
  assert.equal(status, 502);
  assert.equal(data.code, 'MODEL_INVALID_RESPONSE');
  assert.equal(data.recap, undefined);
  assert.equal(calls.length, 1);
  expectAmounts(data.billing, meeting, 1);
  expectAmounts(await balance(meeting), meeting, 1);
});

test('a transport failure retains the hold and replaying its ID cannot issue another model call', async t => {
  const { send, env, calls, balance, meeting } = await fixture(t, () => {
    throw new Error('Connection interrupted ' + env.openai_free_credit_key);
  });
  const headers = { 'X-PDC-Request-ID': crypto.randomUUID() };
  const { status, data } = await send({ headers });
  assert.equal(status, 503);
  assert.equal(data.code, 'ASTRA_USAGE_PENDING');
  assert.equal(data.billing.spentUsd, 0);
  assert.ok(data.billing.heldUsd > 0);
  assert.equal((await send({ headers })).status, 409);
  assert.deepEqual(await balance(meeting), data.billing);
  for (const other of [await balance(), await balance(meeting, crypto.randomUUID())]) {
    assert.equal(other.heldUsd, data.billing.heldUsd);
    assert.equal(other.meetingHeldUsd, 0);
  }
  assert.equal(calls.length, 1);
});

test('Workers uses manual redirect handling and never follows a redirect with credentials', async t => {
  const { send, calls } = await fixture(t, Response.redirect('https://foreign.invalid/', 307));
  const { status, data } = await send();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].redirect, 'manual');
  assert.equal(status, 503);
  assert.equal(data.code, 'ASTRA_USAGE_PENDING');
  assert.ok(data.billing.heldUsd > 0);
});

test('a missing usage receipt keeps the reservation out of the spendable balance', async t => {
  const { send, calls, balance, meeting } = await fixture(t, response(phase, { usage: null }));
  const { status, data } = await send();
  assert.equal(status, 503);
  assert.equal(data.code, 'ASTRA_USAGE_PENDING');
  const receipt = await balance(meeting);
  assert.equal(calls.length, 1);
  assert.equal(receipt.spentUsd, 0);
  assert.ok(receipt.heldUsd > 0);
  assert.equal(receipt.meetingHeldUsd, receipt.heldUsd);
  assert.ok(Math.abs(receipt.remainingUsd + receipt.heldUsd - 10) < 1e-8);
});

test('an upstream auth failure never leaks the provider response or switches to the older key', async t => {
  const { send, env, calls } = await fixture(t, () => Response.json({
    error: { code: 'invalid_api_key', message: 'Rejected ' + env.openai_free_credit_key },
  }, { status: 401 }));
  const { status, data } = await send();
  assert.equal(status, 503);
  assert.equal(data.code, 'ASTRA_AUTH');
  assert.equal(data.billing.remainingUsd, 10);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers.get('authorization'), 'Bearer ' + env.openai_free_credit_key);
});

test('upstream rejections give visitors only a fixed category, never provider details', async t => {
  const cases = [[403, 'permission_denied', 'ASTRA_ACCESS'], [404, 'model_not_found', 'ASTRA_MODEL'],
    [400, 'invalid_json_schema', 'ASTRA_FORMAT'], [400, 'unsupported_parameter', 'ASTRA_REQUEST']];
  const { send, calls } = await fixture(t, ...cases.map(([status, code]) =>
    Response.json({ error: { code, message: 'do not expose', param: 'sensitive' } }, { status })));
  for (const [, , expected] of cases) {
    const { data, status } = await send();
    assert.equal(data.code, expected);
    if (expected === 'ASTRA_FORMAT' || expected === 'ASTRA_REQUEST') assert.equal(status, 422);
    if (expected === 'ASTRA_REQUEST') assert.deepEqual(data.issue, { kind: 'unsupported_parameter' });
    assert.equal(data.billing.remainingUsd, 10);
    assert.doesNotMatch(JSON.stringify(data), /do not expose|sensitive/);
  }
  assert.equal(calls.length, cases.length);
});

test('a malformed production credential stops before reservation and does not fall back', async t => {
  const { env, send, calls } = await fixture(t);
  env.openai_free_credit_key = 'invalid test configuration';
  const { data } = await send();
  assert.equal(data.code, 'ASTRA_AUTH');
  assert.equal(data.billing.remainingUsd, 10);
  assert.equal(calls.length, 0);
});

test('an unclassified rejection checks model access without sending a second question or disclosing the error', async t => {
  const { send, calls } = await fixture(t, Response.json({ error: 'gateway test detail' }, { status: 400 }),
    Response.json({ id: model }));
  const { data } = await send();
  assert.deepEqual(data.issue, { kind: 'transport', status: 400, traced: false, modelStatus: 200 });
  assert.equal(data.billing.remainingUsd, 10);
  assert.doesNotMatch(JSON.stringify(data), /test detail/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'https://api.openai.com/v1/models/' + model);
  assert.equal(calls[1].body, null);
  assert.equal(calls[1].redirect, 'manual');
});

test('escaped credentials in generated JSON are never returned even in a valid phase', async t => {
  const { send, env, calls } = await fixture(t, () => {
    const data = structuredClone(phase);
    data.visibleStatements[0].text = env.openai_free_credit_key;
    return response(null, { output_text: JSON.stringify(data).replace('synthetic-', '\\u0073ynthetic-') });
  });
  const { status, data } = await send();
  assert.equal(status, 502);
  assert.equal(data.code, 'MODEL_INVALID_RESPONSE');
  assert.equal(data.billing.calls, 1);
  assert.equal(calls.length, 1);
});

test('repairing missing speakers charges both model calls under one meeting', async t => {
  const broken = { ...phase, visibleStatements: phase.visibleStatements.slice(1) };
  const { send, calls, balance, meeting } = await fixture(t, response(broken), response(phase));
  const result = await send();
  assert.equal(result.status, 200);
  assert.equal(calls.length, 2);
  expectAmounts(result.data.billing, meeting, 2);
  expectAmounts(await balance(meeting), meeting, 2);
});

function historyRow(row) {
  return {
    roundNumber: row.roundNumber, phaseType: row.phaseType, summary: row.blueWhaleSummary.text,
    dialogue: row.dialogue.map(({ speakerId, text, targetSpeakerId, contributionVote, concernVote }) =>
      ({ speakerId, text, targetSpeakerId, contributionVote, concernVote })),
  };
}

const review = {
  verdict: 'Revise the pilot.', strongestObjection: 'Volunteers might leave.',
  assumptions: ['Stable team'], missingEvidence: ['Availability'],
  reversalConditions: ['Only one volunteer remains'], nextActions: ['Interview both volunteers'],
};

test('company debate preserves back-and-forth speaking order and counts one ballot per member', async t => {
  const members = resolveSessionRoster({ modeId: 'company' });
  const ids = members.map(person => person.id);
  assert.equal(ids.length, 9);
  const base = { mode_id: 'company', active_roster_ids: ids };
  const opening = structuredClone(phase), debate = structuredClone(vote);
  for (const data of [opening, debate]) {
    data.visibleStatements.forEach((line, i) => {
      line.speakerId = ids[i];
      line.targetSpeakerId = data === opening ? null : ids[(i + 1) % ids.length];
    });
    data.memberHistoryPatch.forEach((entry, i) => {
      entry.speakerId = ids[i];
      if (data === debate) {
        entry.contributionVoteGiven = ids[(i + 1) % ids.length];
        entry.concernVoteGiven = ids[(i + 2) % ids.length];
      }
    });
  }
  debate.visibleStatements.unshift({ speakerId: ids[1], statementType: 'challenge', targetSpeakerId: ids[0], text: 'Can the team handle extra demand?' });
  debate.visibleStatements[1].text = 'Cap the pilot at ten readers.';
  debate.visibleStatements[2].text = 'Then measure the queue before expanding.';
  const { calls, send, balance, meeting } = await fixture(t, response(opening), response(debate), response(final));
  const first = await send({ body: base });
  assert.equal(first.status, 200);
  const history = [historyRow(first.data.recap.councilRoom.rounds[0])];
  const next = await send({ body: { ...base, continue_phase: true, phase_type: 'B', discussion_history: history } });
  assert.equal(next.status, 200);
  const { dialogue, voteSummary } = next.data.phase;
  assert.deepEqual(dialogue.map(row => row.text), debate.visibleStatements.map(row => row.text));
  assert.equal(dialogue[0].concernVote, null);
  assert.equal(dialogue[2].concernVote.targetSpeakerId, ids[3]);
  for (const votes of [voteSummary.contributionVotes, voteSummary.concernVotes]) {
    assert.equal(votes.reduce((sum, row) => sum + row.count, 0), 9);
  }
  history.push(historyRow(next.data.phase));
  const recap = await send({ body: { ...base, final_recap: true, discussion_history: history } });
  assert.equal(recap.status, 200);
  assert.match(calls[2].body.input, /extra demand.*ten readers.*measure the queue/);
  history[1].dialogue[0].concernVote = dialogue[2].concernVote;
  const invalid = await send({ body: { ...base, final_recap: true, discussion_history: history } });
  assert.equal(invalid.data.code, 'INVALID_HISTORY');
  expectAmounts(await balance(meeting), meeting, 3);
  assert.equal(calls.length, 3);
});

test('a full meeting carries long turns, replies and votes into a separately metered review', async t => {
  const opening = structuredClone(phase), debate = structuredClone(vote), summary = structuredClone(final);
  const marker = '原话保留到末尾';
  const full = '要先检验读者是否会来，再判断能否每周举办。'.repeat(43) + '\n\n' + marker;
  const objection = '先检查第一周是否有读者重复参加。'.repeat(32) + '质疑的完整原因';
  opening.visibleStatements[0].text = full;
  opening.blueWhaleSummary.text = '先检查来访意愿。'.repeat(100) + '不可遗漏的主持人结论';
  debate.visibleStatements[1].text = '我不同意改变时间就能解决到场率问题。'.repeat(29) + '质询原话末尾';
  debate.memberHistoryPatch[1].historyNote = objection;
  summary.recap.finalRecommendation = '行动取决于志愿者确认的排班。'.repeat(87) + '完整建议结尾';
  summary.recap.nextActions = Array.from({ length: 11 }, (_, i) => 'Step ' + (i + 1));
  const { calls, meeting, send, balance } = await fixture(t, response(opening), response(debate), response(summary), response(review));
  const ask = '我打算组织一次读书会。'.repeat(240) + '\n第二段的关键约束';
  const base = { user_question: ask, council_tier: 'standard', user_interventions: [{ id: 'key-1', text: condition }] };
  const initial = await send({ body: base });
  assert.equal(initial.status, 200);
  assert.equal(initial.data.effectiveTier, 'advanced');
  assert.equal(initial.data.recap.councilTier, 'advanced');
  const first = historyRow(initial.data.recap.councilRoom.rounds[0]);
  assert.equal(first.dialogue[0].text, full);
  assert.equal(first.summary, opening.blueWhaleSummary.text);
  const next = await send({ body: { ...base, continue_phase: true, phase_type: 'B', discussion_history: [first] } });
  assert.equal(next.status, 200);
  const second = historyRow(next.data.phase);
  assert.equal(second.dialogue[1].text, debate.visibleStatements[1].text);
  assert.equal(second.dialogue[1].concernVote.reason, objection);
  const context = { ...base, discussion_history: [first, second] };
  const result = await send({ body: { ...context, final_recap: true } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.recap, summary.recap);
  assert.equal(calls.length, 3);
  const audited = await send({ body: { ...context, advanced_final_audit: true, final_recap_data: result.data.recap } });
  assert.equal(audited.status, 200);
  assert.deepEqual(audited.data.audit, review);
  expectAmounts(await balance(meeting), meeting, 4);
  assert.equal(calls.length, 4);
  for (const [index, call] of calls.entries()) {
    const { input, reasoning, model: chosen, text } = call.body;
    assert.equal(chosen, model);
    assert.equal(reasoning.effort, 'high');
    assert.ok(input.includes('第二段的关键约束'));
    assert.ok(input.includes(condition));
    if (index > 0) {
      assert.equal(input.split(marker).length, 2);
      assert.ok(input.includes('不可遗漏的主持人结论'));
    }
    if (index > 1) {
      assert.ok(input.includes('质询原话末尾'));
      assert.ok(input.includes('质疑的完整原因'));
    }
    if (index === 3) {
      assert.equal(text.format.name, 'pdc_decision_review');
      assert.ok(input.includes('完整建议结尾'));
    }
  }
});

test('a concern tie requires a defense and revote, never a subjective or automatic removal', async t => {
  const candidates = roster.slice(0, 2).map(p => p.id);
  const tied = structuredClone(vote);
  // 4–4–1. Use distinct targets other than the speaker for each ballot.
  tied.memberHistoryPatch.forEach((row, i) => {
    row.concernVoteGiven = roster[i === 8 ? 2 : 1 - i % 2].id;
    row.contributionVoteGiven = roster.find(p => p.id !== row.speakerId && p.id !== row.concernVoteGiven).id;
  });
  const runoff = { summary: 'A controlled pilot can resolve the dispute.', statements: roster.map(({ id }, i) => ({
    speakerId: id, text: 'Consider the objection raised in the opening. Defense ' + i,
    concernTargetId: candidates[i === 0 ? 1 : 0], reason: 'Unclear threshold ' + i,
  })) };
  const { calls, send, meeting, balance } = await fixture(t, response(tied), response(runoff));
  const first = await send({ body: { continue_phase: true, phase_type: 'B' } });
  assert.equal(first.status, 200);
  assert.equal(first.data.phase.rosterUpdate.shouldArchivePerspective, false);
  assert.deepEqual(new Set(first.data.phase.voteSummary.runoffIds), new Set(candidates));
  const context = { continue_phase: true, discussion_history: [historyRow(first.data.phase)] };
  assert.equal((await send({ body: { ...context, phase_type: 'A' } })).status, 400);
  const second = await send({ body: { ...context, phase_type: 'PK' } });
  assert.equal(second.status, 200);
  assert.equal(second.data.phase.phaseType, 'PK');
  assert.equal(second.data.phase.dialogue.length, roster.length);
  assert.ok(second.data.phase.dialogue.every(row => row.contentSource === 'model' && row.concernVote && !row.contributionVote));
  assert.equal(second.data.phase.rosterUpdate.archivedSpeakerId, candidates[0]);
  assert.deepEqual(second.data.phase.voteSummary.runoffIds, []);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.text.format.name, 'pdc_concern_runoff');
  expectAmounts(await balance(meeting), meeting, 2);
});

test('invalid transcript, runoff or review requests stop before any billing or inference', async t => {
  const { calls, send, balance } = await fixture(t);
  for (const body of [
    { continue_phase: true, phase_type: 'PK' },
    { continue_phase: true, discussion_history: [{ phaseType: 'A', roundNumber: 1, dialogue: [{ speakerId: 'outsider', text: 'Hello' }], summary: '' }] },
    { advanced_final_audit: true, final_recap: true },
    { advanced_final_audit: true, final_recap_data: final.recap },
    { advanced_final_audit: true, final_recap_data: { finalRecommendation: '' }, discussion_history: [{ phaseType: 'A', roundNumber: 1, dialogue: [{ speakerId: roster[0].id, text: 'Hello' }], summary: '' }] },
  ]) assert.equal((await send({ body })).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await balance()).remainingUsd, 10);
});
