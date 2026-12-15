import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/mcp.js';
import { runTool } from '../functions/_shared/mcp-catalog.js';

const endpoint = 'https://www.mapkai.com/mcp';
const example = '0412-diversification';
const modern = '2026-07-28';
const legacy = '2025-11-25';
const bundle = process.env.MCP_TEST_BUNDLE && (await import(process.env.MCP_TEST_BUNDLE)).default;
const asset = path => readFileSync(new URL('../public' + path, import.meta.url), 'utf8');
const ASSETS = {
  async fetch(req) {
    assert.match(req.url, /^https:\/\/www\.mapkai\.com\/content\/(field-fables-index\.js|question-banks\.js|field-fable-bodies\/[a-z\d-]+\.json\?v=[a-f0-9]{16})$/);
    return new Response(asset(new URL(req.url).pathname));
  },
};
function database() {
  const db = new DatabaseSync(':memory:');
  return {
    db,
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        run: () => statement.run(),
        bind: (...values) => ({ first: () => statement.get(...values) }),
      };
    },
  };
}

function fixture(env = { MAPKAI_DB: database(), ASSETS }, url = endpoint) {
  function send(body, headers = {}, method = 'POST') {
    const request = new Request(url, { method, headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      'CF-Connecting-IP': '192.0.2.4', ...headers,
    }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return bundle ? bundle.fetch(request, env, { waitUntil() {} }) : onRequest({ request, env });
  }
  async function rpc(method, params = {}, headers = {}, status = 200) {
    const response = await send({ jsonrpc: '2.0', id: 0, method, params }, headers);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const data = await response.json();
    assert.equal(data.jsonrpc, '2.0');
    assert.equal(data.id, 0);
    return data;
  }
  async function call(name, args) {
    const { result } = await rpc('tools/call', { name, arguments: args }, { 'MCP-Protocol-Version': legacy });
    assert.ok(!result.isError, result.content[0].text);
    assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text));
    return result.structuredContent;
  }
  return { send, rpc, call };
}

test('Ordinary GET and HEAD expose the bilingual guide without client scripts or a database', async () => {
  const { send, rpc } = fixture({});
  const { tools } = (await rpc('tools/list')).result;
  for (const [url, lang] of [[endpoint, 'en'], [endpoint + '?lang=zh', 'zh']]) {
    const guide = fixture({}, url);
    for (const Accept of ['*/*', 'text/*', 'text/html, */*;q=0.8', 'TEXT/HTML', 'text/markdown;q=0.5,text/html']) {
      const page = await guide.send(undefined, { Accept }, 'GET');
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('Content-Language'), lang);
      assert.match(page.headers.get('Vary'), /Accept-Language/i);
      assert.match(page.headers.get('Content-Type'), /^text\/html/);
      const html = await page.text();
      assert.ok(html.includes('<link rel="canonical" href="' + url + '">'));
      assert.match(html, /<meta name="description"/);
      const body = html.split('<main>')[1].split('</main>')[0].replace(/<[^>]+>/g, ' ');
      assert.ok(body.includes(endpoint) && body.includes('Streamable HTTP'));
      assert.ok(body.includes(lang === 'zh' ? '无需登录' : 'no authentication'));
      for (const t of tools) assert.ok(body.includes(t.name));
    }
    const head = await guide.send(undefined, { Accept: '*/*' }, 'HEAD');
    assert.equal(head.status, 200);
    assert.match(head.headers.get('Content-Type'), /^text\/html/);
    assert.equal(await head.text(), '');
    assert.ok(asset('/sitemap.xml').includes('<loc>' + url + '</loc>'));
  }
  assert.equal(asset('/sitemap.xml'), readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8'));
  const request = new Request(endpoint);
  assert.ok(!request.headers.has('Accept'));
  const page = bundle ? await bundle.fetch(request, {}, { waitUntil() {} }) : await onRequest({ request, env: {} });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Content-Type'), /^text\/html/);
  for (const Accept of ['text/event-stream, */*', 'text/html, TEXT/EVENT-STREAM', 'application/json', 'text/html;q=0, */*', '*/*;q=0']) {
    assert.equal((await send(undefined, { Accept }, 'GET')).status, 405);
  }
  assert.equal((await send(undefined, { Accept: '*/*', Origin: 'https://example.org' }, 'GET')).status, 403);
});

test('Text readers receive a guide in the requested language and format', async () => {
  const { send } = fixture({});
  for (const type of ['text/markdown', 'text/plain']) {
    const headers = { Accept: type + ', */*;q=0.8', 'Accept-Language': 'zh-CN' };
    const response = await send(undefined, headers, 'GET');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), type + '; charset=utf-8');
    const guide = await response.text();
    for (const term of [endpoint, 'Streamable HTTP', '无需登录', 'search_knowledge', 'get_story']) assert.ok(guide.includes(term));
    assert.doesNotMatch(guide, /<script|<html/);
    const head = await send(undefined, headers, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
  }
});

test('Browser connection page, strict origin, HTTP and JSON-RPC handling', async () => {
  const { send, rpc } = fixture({});
  const page = await send(undefined, { Accept: 'text/html', 'Accept-Language': 'zh-CN' }, 'GET');
  assert.match(page.headers.get('Content-Security-Policy'), /script-src 'nonce-/);
  const html = await page.text();
  assert.ok(html.includes(endpoint) && html.includes('海边的两件背心'));
  assert.equal((await send(undefined, {}, 'GET')).status, 405);
  assert.equal((await send(undefined, {}, 'DELETE')).status, 405);
  assert.equal((await send({}, { Origin: 'https://www.mapkai.com.example.org' })).status, 403);
  const preflight = await send(undefined, { Origin: 'https://claude.ai' }, 'OPTIONS');
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://claude.ai');
  assert.equal((await send({}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await send({}, { Accept: 'text/event-stream' })).status, 406);
  assert.equal((await send('{'.repeat(33000), { 'Content-Length': '1' })).status, 413);
  assert.equal((await (await send('{')).json()).error.code, -32700);
  assert.equal((await (await send([])).json()).error.code, -32600);
  assert.equal((await rpc('no/method')).error.code, -32601);
  assert.equal((await rpc('tools/call', { name: 'write_progress' })).error.code, -32602);
});

test('Initialization and bilingual lesson through real HTTP handlers', async () => {
  const { send, rpc, call } = fixture();
  for (const protocolVersion of [legacy, '2025-06-18', '2025-03-26']) {
    const { result } = await rpc('initialize', { protocolVersion, clientInfo: { name: 'test', version: '1' }, capabilities: {} });
    assert.equal(result.protocolVersion, protocolVersion);
    assert.deepEqual(result.capabilities, { tools: {} });
  }
  const notified = await send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notified.status, 202);
  assert.equal(await notified.text(), '');
  const { tools } = (await rpc('tools/list')).result;
  assert.equal(tools.length, 6);
  assert.ok(tools.every(t => t.annotations.readOnlyHint && !t.annotations.openWorldHint && !t.inputSchema.additionalProperties));
  for (const lang of ['en', 'zh']) {
    const { categories } = await call('explore_subjects', { lang });
    assert.equal(categories.length, 11);
    const { results } = await call('search_knowledge', { query: lang === 'zh' ? '风险分散' : 'diversification', lang });
    assert.equal(results[0].id, example);
    const args = { id: example, lang };
    const opening = await call('get_story', { ...args, part: 'opening' });
    assert.match(opening.paragraphs.at(-1), /phone rang|手机先响了/);
    const ending = await call('get_story', { ...args, part: 'ending' });
    assert.match(ending.paragraphs[0], /afternoon|下午也别来了/);
    assert.ok((await call('get_concept', args)).boundary);
    const song = (await call('get_music', args)).songs[0];
    assert.equal(song.title, 'Same Ramp, Same Wind');
    assert.ok(song.url.startsWith('https://www.mapkai.com/share/song/'));
    assert.equal((await call('get_question', args)).kind, 'reflection');
    const question = await call('get_question', { subject: '04', lang });
    assert.ok(question.options.length && question.question && question.subject === '04');
    assert.doesNotMatch(JSON.stringify(Object.keys(question)), /answer|explanation/i);
  }
});

test('Per-request discovery, version negotiation and header matching', async () => {
  const { rpc } = fixture();
  const _meta = { 'io.modelcontextprotocol/protocolVersion': modern,
    'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
    'io.modelcontextprotocol/clientCapabilities': {} };
  const headers = { 'MCP-Protocol-Version': modern, 'Mcp-Method': 'server/discover' };
  const { result } = await rpc('server/discover', { _meta }, headers);
  assert.equal(result.resultType, 'complete');
  assert.ok(result.supportedVersions.includes(modern) && result.supportedVersions.includes(legacy));
  assert.equal(result._meta['io.modelcontextprotocol/serverInfo'].name, 'mapkai');
  assert.equal((await rpc('tools/list', { _meta }, headers, 400)).error.code, -32020);
  assert.equal((await rpc('tools/list', {}, { 'MCP-Protocol-Version': '2099-01-01' }, 400)).error.code, -32022);
  const params = { _meta, name: 'explore_subjects' };
  const h = { ...headers, 'Mcp-Method': 'tools/call' };
  assert.equal((await rpc('tools/call', params, h, 400)).error.code, -32020);
  const subjects = await rpc('tools/call', params, { ...h, 'Mcp-Name': params.name });
  assert.equal(subjects.result.structuredContent.categories.length, 11);
});

test('Invalid parameters, unavailable services, and quota with a real SQLite counter', async () => {
  const MAPKAI_DB = database();
  const { rpc, call, send } = fixture({ MAPKAI_DB, ASSETS });
  for (const args of [{ id: '../../private' }, { id: example, lang: 'de' }, { id: example, path: '/' }, { id: '0000-unknown' }]) {
    assert.equal((await rpc('tools/call', { name: 'get_story', arguments: args })).result.isError, true);
  }
  for (const args of [{ query: 'x', limit: 9 }, { query: 'a'.repeat(121) }, { query: '' }]) {
    assert.equal((await rpc('tools/call', { name: 'search_knowledge', arguments: args })).result.isError, true);
  }
  const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'explore_subjects' } };
  assert.equal((await fixture({}).send(body)).status, 503);
  await call('explore_subjects', {});
  const key = MAPKAI_DB.db.prepare('SELECT rate_key FROM rate_limits').get().rate_key;
  assert.match(key, /^mcp:[0-9a-f]{64}$/);
  MAPKAI_DB.db.exec('UPDATE rate_limits SET count=60');
  const limited = await send(body);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('Retry-After')) > 0);
  assert.equal((await send(body, { 'CF-Connecting-IP': '192.0.2.8' })).status, 200);
  assert.equal((await rpc('tools/list')).result.tools.length, 6);
});

test('Only public approved bilingual material, all stories, subjects and linked songs', async () => {
  const rows = JSON.parse(asset('/content/field-fables-index.js').split(' = ')[1].trim().slice(0, -1));
  assert.equal(rows.length, 240);
  const run = (name, args) => runTool(name, args, { ASSETS });
  const categories = (await run('explore_subjects', {})).categories;
  const fields = new Set();
  for (const { code } of categories) {
    for (const item of (await run('explore_subjects', { categoryCode: code })).fields) fields.add(item.code);
    assert.equal((await run('get_question', { subject: code })).subject, code);
  }
  assert.equal(fields.size, 80);
  let count = 0;
  for (const { id, fieldCode } of rows) {
    assert.ok(fields.has(fieldCode));
    if ((await run('get_music', { id })).songs.length) count++;
    for (const lang of ['zh', 'en']) {
      const { paragraphs } = await run('get_story', { id, lang });
      const opening = await run('get_story', { id, lang, part: 'opening' });
      const ending = await run('get_story', { id, lang, part: 'ending' });
      assert.ok(opening.paragraphs.length && ending.paragraphs.length);
      assert.deepEqual(opening.paragraphs.concat(ending.paragraphs), paragraphs);
      const lesson = await run('get_concept', { id, lang });
      assert.ok(lesson.explanation && lesson.references.length && lesson.boundary);
      assert.ok((await run('get_question', { id, lang })).question);
    }
  }
  assert.ok(count >= 210);
  await assert.rejects(runTool('get_story', { id: example }, { ASSETS: { fetch: () => new Response('<html>') } }), /unavailable/);
});
