// Stateless Streamable HTTP. Only the public catalog sees tool arguments.
import { readBoundedBody } from './api/_shared/bounded-body.js';
import { checkRateLimit, requesterKey } from './api/_shared/rate-limit.js';
import { CatalogInputError, runTool } from './_shared/mcp-catalog.js';
import { connectionPage } from './_shared/mcp-page.js';

const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26'];
const supported = [modern, ...legacy];
const serverInfo = { name: 'mapkai', title: 'MapKAI', version: '1.0.0', websiteUrl: 'https://www.mapkai.com/mcp' };
const capabilities = { tools: {} };
const instructions = 'Search MapKAI with a short topic in English or Chinese. Send no personal details. ' +
  'For an interactive lesson, tell the opening, ask for a prediction and wait. Then share the ending, ' +
  'explain the concept and its limits, and offer a reflection question and any song link. ' +
  'Credit MapKAI with the story URL. Playback and map progress take place on the website.';

const lang = { type: 'string', enum: ['en', 'zh'], default: 'en', description: 'Language for the result.' };
const id = { type: 'string', pattern: '^[0-9]{4}-[a-z0-9-]+$', maxLength: 96, description: 'Story ID from search_knowledge.' };
const category = { type: 'string', pattern: '^[0-9]{2}$', description: 'Broad subject code, for example 04.' };
function tool(name, title, description, properties, required = []) {
  return {
    name, title, description,
    inputSchema: { type: 'object', properties: { ...properties, lang }, required, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}
const tools = [
  tool('search_knowledge', 'Search MapKAI', 'Find stories by a short topic, concept, or title in English or Chinese. Returns IDs and links.', {
    query: { type: 'string', minLength: 1, maxLength: 120 },
    limit: { type: 'integer', minimum: 1, maximum: 8 },
    fieldCode: { type: 'string', pattern: '^[0-9]{4}$' },
  }, ['query']),
  tool('get_story', 'Read a story', 'Read a single MapKAI story. For a guessing game, show only the opening and wait for a reply before retrieving the ending.', {
    id, part: { type: 'string', enum: ['full', 'opening', 'ending'], default: 'full' },
  }, ['id']),
  tool('get_concept', 'Explain a concept', 'Read the concept, reasoning steps, limits and sources for one story.', { id }, ['id']),
  tool('get_music', 'Find a song', 'Look up companion songs by story ID. Share the listening links when available.', { id }, ['id']),
  tool('get_question', 'Ask a practice question', 'Get a story reflection by id, or a blind map question by optional subject. Choose at most one. Does not save progress.', { id, subject: category }),
  tool('explore_subjects', 'Browse subjects', 'List broad subjects, or pass a categoryCode to list its fields.', { categoryCode: category }),
];

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function validate({ properties, required }, args) {
  if (!object(args) || required.some(key => !Object.hasOwn(args, key))) return false;
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, key)) return false;
    const rule = properties[key];
    if (rule.type === 'integer') {
      if (!Number.isSafeInteger(value) || value < rule.minimum || value > rule.maximum) return false;
    } else if (typeof value !== 'string' || !value.trim() || value.length > (rule.maxLength ?? 96)
      || (rule.enum && !rule.enum.includes(value)) || (rule.pattern && !new RegExp(rule.pattern).test(value))) return false;
  }
  return true;
}

function decodeName(name) {
  const encoded = name?.match(/^=\?base64\?([A-Za-z0-9+/]+=*)\?=$/);
  if (!encoded) return name;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(encoded[1]), c => c.charCodeAt(0)));
  } catch { return null; }
}

const allowedOrigins = new Set([
  'https://www.mapkai.com', 'https://mapkai.com', 'https://mapkai.pages.dev',
  'https://claude.ai', 'https://chatgpt.com', 'https://glama.ai',
]);
const allow = 'GET, HEAD, POST, OPTIONS';
const maxBytes = 32 * 1024;
export async function onRequest({ request, env }) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin, Accept',
  });
  if (origin !== null) {
    const url = new URL(request.url);
    const sameHost = origin === url.origin && (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || url.hostname.endsWith('.mapkai.pages.dev'));
    if (!sameHost && !allowedOrigins.has(origin)) return new Response(null, { status: 403, headers });
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', allow);
    headers.set('Access-Control-Allow-Headers', 'Content-Type, MCP-Protocol-Version, Mcp-Method, Mcp-Name');
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const accept = request.headers.get('Accept') || '*/*';
  if (['GET', 'HEAD'].includes(request.method) && accept.includes('text/html') && !accept.includes('text/event-stream')) {
    return connectionPage(request);
  }
  if (request.method !== 'POST') {
    headers.set('Allow', allow);
    return new Response(null, { status: 405, headers });
  }
  let requestId = null;
  const reply = (data, status = 200) => Response.json({ jsonrpc: '2.0', id: requestId, ...data }, { status, headers });
  const error = (code, message, status = 400, data) => reply({ error: { code, message, data } }, status);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return error(-32600, 'Send application/json.', 415);
  }
  if (!accept.includes('application/json') && !accept.includes('*/*')) return error(-32600, 'Accept application/json.', 406);
  let body;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBoundedBody(request, maxBytes)));
  } catch (e) {
    return e.status === 413 ? error(-32600, 'Request too large.', 413) : error(-32700, 'Parse error');
  }
  if (!object(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string' || !body.method
    || ('id' in body && typeof body.id !== 'string' && !Number.isSafeInteger(body.id))) return error(-32600, 'Invalid request');
  const { method, params = {} } = body;
  requestId = body.id ?? null;
  if (!object(params)) return error(-32602, 'Invalid params');
  const header = request.headers.get('MCP-Protocol-Version');
  const version = params._meta?.['io.modelcontextprotocol/protocolVersion'];
  const current = header === modern || version === modern;
  const mirroredMethod = request.headers.get('Mcp-Method');
  const mirroredName = decodeName(request.headers.get('Mcp-Name'));
  if ((current && (!header || !version || !mirroredMethod || (method === 'tools/call' && !mirroredName)))
    || (version !== undefined && header !== version)
    || (mirroredMethod !== null && mirroredMethod !== method)
    || (request.headers.has('Mcp-Name') && (!mirroredName || mirroredName !== (params.name ?? params.uri)))) {
    return error(-32020, 'Missing or mismatched MCP headers');
  }
  if (header !== null && !supported.includes(header)) {
    return error(-32022, 'Unsupported protocol version', 400, { supported, requested: header });
  }
  if (requestId === null) {
    return method.startsWith('notifications/') ? new Response(null, { status: 202, headers }) : error(-32600, 'Request ID required');
  }
  const success = result => reply({ result: current || method === 'server/discover' ? {
    resultType: 'complete', _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo }, ...result,
  } : result });
  if (method === 'server/discover') return success({ supportedVersions: supported, capabilities, instructions });
  if (method === 'initialize' && !current) {
    if (typeof params.protocolVersion !== 'string') return error(-32602, 'Missing protocolVersion');
    const protocolVersion = legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0];
    return success({ protocolVersion, capabilities, serverInfo, instructions });
  }
  if (method === 'ping') return success({});
  if (method === 'tools/list') return success({ tools });
  if (method !== 'tools/call') return error(-32601, 'Method not found', current ? 404 : 200);
  const def = tools.find(t => t.name === params.name);
  if (!def) return error(-32602, 'Unknown tool. Use tools/list.', 200);
  const args = params.arguments === undefined ? {} : params.arguments;
  const toolError = text => success({ isError: true, content: [{ type: 'text', text }] });
  if (!validate(def.inputSchema, args) || (args.id && args.subject)) {
    return toolError('Invalid arguments for ' + def.name + '. Check tools/list for the input schema.');
  }
  // Only actual tool calls spend quota. Handshakes and discovery never touch D1.
  try {
    const quota = await checkRateLimit(env.MAPKAI_DB, 'mcp:' + await requesterKey(request),
      { limit: 60, windowSeconds: 60, required: true });
    if (!quota.ok) {
      if (quota.unavailable) return error(-32603, 'Service temporarily unavailable', 503);
      headers.set('Retry-After', String(quota.retryAfter));
      return error(-32000, 'Rate limit reached. Retry later.', 429);
    }
  } catch { return error(-32603, 'Service temporarily unavailable', 503); }
  try {
    const data = await runTool(def.name, args, { ASSETS: env.ASSETS });
    return success({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
  } catch (e) {
    return toolError(e instanceof CatalogInputError ? e.message : 'MapKAI content temporarily unavailable. Try again later.');
  }
}
