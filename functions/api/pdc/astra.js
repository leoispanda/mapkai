import { privateHeaders } from '../../_shared/founder-access.js';
import { admitAiRequest } from '../_shared/ai-usage.js';
import { json } from './_shared.js';
import { isSameOrigin } from '../_shared/rate-limit.js';
import { runCouncilRequest } from './start.js';
import { astraError, astraLedger, astraModel, finalOutputFloor } from './astra-billing.js';
import { matchesSchema, pdcProviderError, readProviderJson } from './gemini-provider.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const failures = {
  ASTRA_BUDGET_LIMIT: 402, ASTRA_DUPLICATE: 409, ASTRA_QUOTA: 429,
  ASTRA_USAGE_PENDING: 503, ASTRA_UNAVAILABLE: 503,
  ASTRA_AUTH: 503, ASTRA_ACCESS: 503, ASTRA_MODEL: 503, ASTRA_FORMAT: 422, ASTRA_REQUEST: 422,
};
const quotaCodes = new Set(['credit_balance_exhausted', 'insufficient_quota', 'billing_hard_limit_reached',
  'api_key_spend_limit_exceeded', 'project_spend_limit_exceeded', 'organization_spend_limit_exceeded']);
// An upstream 400 must remain a JSON rejection. Pages can replace 502
// responses with an HTML gateway page and discard the meeting receipt.
async function invalidRequest(response, payload, key) {
  const { error } = payload;
  const reason = [typeof error === 'string' ? error : error?.message, error?.code, error?.type,
    payload.message, payload.detail].filter(v => typeof v === 'string').join(' ').toLowerCase();
  const param = String(error?.param || '');
  if (/api[ _-]?key|authentication|bearer token|invalid credential/.test(reason)) return astraError('ASTRA_AUTH');
  if (/verif(y|ied|ication)|organization must be|country|region|territory|access.denied|permission/.test(reason)) {
    return astraError('ASTRA_ACCESS');
  }
  if (/quota|insufficient.credit|billing.hard.limit|balance.exhausted/.test(reason)) return astraError('ASTRA_QUOTA', 429);
  if (error?.code === 'invalid_json_schema' || /^text\.format/.test(param) || /json.schema|schema for/.test(reason)) {
    return astraError('ASTRA_FORMAT', 422);
  }
  const fields = ['service_tier', 'reasoning', 'max_output_tokens', 'store', 'safety_identifier',
    'instructions', 'authorization', 'model', 'input', 'text'];
  const field = fields.find(name => param === name || param.startsWith(name + '.'))
    || fields.find(name => reason.includes(name));
  const kind = ['unsupported_parameter', 'unsupported_value', 'invalid_value', 'invalid_type',
    'missing_required_parameter', 'context_length_exceeded', 'invalid_api_key',
    'account_deactivated', 'billing_not_active', 'invalid_request_error'].find(name => name === error?.code || name === error?.type);
  const issue = { field, kind };
  if (!field && !kind) {
    // Distinguish gateway failures and unavailable models from invalid input
    // without resubmitting the user's prompt or starting a second generation.
    issue.status = response.status;
    issue.traced = response.headers.has('x-request-id');
    const categories = {
      policy: /safety|policy|moderation|guardrail|prohibited|blocked|violat/,
      transport: /gateway|proxy|route|connect|origin|upstream|cloudflare|domain|network/,
      encoding: /json|decode|malformed|parse|encoding|invalid.body|unicode/,
      project: /account|organization|project|subscription|disabled|token|payment/,
      size: /length|size|large|limit|maximum/,
    };
    issue.kind = Object.keys(categories).find(name => categories[name].test(reason)) || 'unclassified';
    try {
      const meta = await fetch('https://api.openai.com/v1/models/' + astraModel, {
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
        redirect: 'manual', signal: AbortSignal.timeout(4000),
      });
      await meta.body?.cancel();
      issue.modelStatus = meta.status;
      if (meta.status === 401) return astraError('ASTRA_AUTH');
      if (meta.status === 404) return astraError('ASTRA_MODEL');
    } catch { issue.modelStatus = 0; }
  }
  return Object.assign(astraError('ASTRA_REQUEST', 422), { issue });
}
const reject = (code, status, billing, issue) => json({
  ok: false, code, error: code, billing, issue,
  message: code === 'ASTRA_BUDGET_LIMIT' ? '今天已经到了限额了' : undefined,
}, status, privateHeaders);

export async function onRequest({ request, env = {}, waitUntil }) {
  const post = request.method === 'POST';
  if (new URL(request.url).origin !== 'https://www.mapkai.com'
    || request.headers.get('Sec-Fetch-Site') === 'cross-site'
    || ((post || request.headers.has('Origin')) && !isSameOrigin(request))) {
    return reject('INVALID_ORIGIN', 403);
  }
  if (!['GET', 'POST'].includes(request.method)) return reject('METHOD_NOT_ALLOWED', 405);
  const meetingId = request.headers.get('X-PDC-Meeting-ID') || '';
  const requestId = request.headers.get('X-PDC-Request-ID') || '';
  const receiptId = request.headers.get('X-PDC-Receipt-ID') || '';
  if (((post || meetingId || receiptId) && (!uuid.test(meetingId) || !uuid.test(receiptId)))
    || (post && !uuid.test(requestId))) {
    return reject('INVALID_REQUEST_ID', 400);
  }
  const key = String(env.openai_free_credit_key || '').trim()
    .replace(/^(['"])(.+)\1$/, '$2').replace(/^Bearer\s+/i, '').trim();
  let ledger;
  try {
    ledger = await astraLedger(env.MAPKAI_DB, meetingId, requestId, receiptId);
    if (!post) return json({ ok: true, model: astraModel, billing: await ledger.summary() }, 200, privateHeaders);
    if (!key) throw astraError('ASTRA_UNAVAILABLE');
    if (/\s/.test(key) || !key.startsWith('sk-')) throw astraError('ASTRA_AUTH');
    const deadline = Date.now() + 60000;
    // The Gemini route never receives this capability. No fallback or automatic
    // switch to another credential when accounting or a response fails.
    const response = await runCouncilRequest(request, {
      PDC_DIALOGUE_PROVIDER: 'openai',
      PDC_OPENAI_PHASE_MODEL: astraModel,
      PDC_OPENAI_FINAL_MODEL: astraModel,
      astraGenerate(options) {
        const job = generate(options, { env, request, key, ledger, deadline });
        // Let an in-flight call finish recording usage if the browser disconnects.
        waitUntil?.(job.then(() => {}, () => {}));
        return job;
      },
    });
    const data = await response.json();
    return json({ ...data, billing: await ledger.summary() }, response.status, privateHeaders);
  } catch (error) {
    const code = Object.hasOwn(failures, error?.code) ? error.code : 'ASTRA_UNAVAILABLE';
    return reject(code, failures[code], await ledger?.summary().catch(() => undefined),
      code === 'ASTRA_REQUEST' ? error.issue : undefined);
  }
}

async function generate(options, { env, request, key, ledger, deadline }) {
  const { model, instructions, prompt, schemaName, schema, diagnostics, durationKey } = options;
  if (model !== astraModel || !['pdc_phase_dialogue', 'pdc_final_recap'].includes(schemaName)) {
    throw astraError('ASTRA_UNAVAILABLE');
  }
  const started = Date.now();
  if (started >= deadline || request.signal?.aborted) throw pdcProviderError('MODEL_TIMEOUT', 504);
  const maxOutput = Math.max(options.maxOutputTokens, schemaName === 'pdc_final_recap' ? finalOutputFloor : 5000);
  const body = JSON.stringify({
    model, store: false, service_tier: 'default', reasoning: { effort: 'low' },
    // Standard short cache lifetime is the default. No optional cache overrides.
    max_output_tokens: maxOutput,
    instructions: instructions + ' Preserve the positions actually expressed. When voting, ground each concern in the prior statements and use distinct active peer IDs for the two votes. Never infer a position from a role alone.',
    input: prompt, text: { format: { type: 'json_schema', name: schemaName, strict: true, schema } },
  });
  await ledger.checkCapacity(body, maxOutput);
  const slot = await admitAiRequest(env, 'pdc', request);
  if (slot.status !== 200) throw pdcProviderError(slot.status === 429 ? 'MODEL_RATE_LIMITED' : 'MODEL_UNAVAILABLE', slot.status);
  try {
    const settle = await ledger.reserve(body, maxOutput);
    const ms = deadline - Date.now();
    if (ms <= 0 || request.signal?.aborted) {
      await settle(null);
      throw pdcProviderError('MODEL_TIMEOUT', 504);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    let response, payload;
    try {
      response = await fetch('https://api.openai.com/v1/responses', {
        // Workers only supports manual or follow. Never forward the bearer
        // credential to a redirect target.
        method: 'POST', redirect: 'manual', body, signal: controller.signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' },
      });
      if (response.status >= 300 && response.status < 400) throw astraError('ASTRA_USAGE_PENDING');
      payload = await readProviderJson(response, controller.signal);
      // Bill even incomplete, refused or malformed model output before parsing.
      // Only a definitive rejection can release a reservation without usage.
      if (payload?.usage) await settle(payload.usage);
      else if ([400, 401, 402, 403, 404, 413, 422, 429].includes(response.status) && payload?.error) await settle(null);
      else throw astraError('ASTRA_USAGE_PENDING');
    } catch {
      throw astraError('ASTRA_USAGE_PENDING');
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok || payload.error) {
      // Only fixed categories reach visitors. Provider error bodies can include
      // credentials, account identifiers and excerpts from submitted content.
      if (quotaCodes.has(payload.error?.code || payload.error?.type)) throw astraError('ASTRA_QUOTA', 429);
      if (response.status === 429) throw pdcProviderError('MODEL_RATE_LIMITED', 429);
      if (response.status === 401 || payload.error?.code === 'invalid_api_key') throw astraError('ASTRA_AUTH');
      if (response.status === 404 || payload.error?.code === 'model_not_found') throw astraError('ASTRA_MODEL');
      if (response.status === 403) throw astraError('ASTRA_ACCESS');
      if ([400, 413, 422].includes(response.status)) throw await invalidRequest(response, payload, key);
      throw astraError('ASTRA_UNAVAILABLE');
    }
    const parts = Array.isArray(payload.output) ? payload.output.flatMap(row => row?.content || []) : [];
    if (parts.some(p => p.type === 'refusal') || payload.incomplete_details?.reason === 'content_filter') {
      throw pdcProviderError('MODEL_BLOCKED', 422);
    }
    if (payload.status !== 'completed') throw pdcProviderError('MODEL_INVALID_RESPONSE', 502);
    const text = payload.output_text ?? parts.filter(p => p.type === 'output_text').map(p => p.text).join('');
    if (!text || typeof text !== 'string' || text.includes(key)) throw pdcProviderError('MODEL_INVALID_RESPONSE', 502);
    let value;
    try { value = JSON.parse(text); } catch { throw new Error('Invalid JSON'); }
    if (JSON.stringify(value).includes(key)) throw pdcProviderError('MODEL_INVALID_RESPONSE', 502);
    if (!matchesSchema(value, schema)) throw new Error('Invalid JSON shape');
    if (diagnostics) Object.assign(diagnostics, {
      [durationKey]: Date.now() - started, schemaName, strict: true, maxOutputTokens: maxOutput,
      promptCharLength: prompt.length, outputCharLength: text.length,
    });
    return value;
  } finally {
    await slot.release();
  }
}
