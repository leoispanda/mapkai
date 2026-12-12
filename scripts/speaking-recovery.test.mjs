import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { translations } from '../speaking/translations.js';

const source = readFileSync(new URL('../speaking/app.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/await import\('.*gemini\.js[^']*'\)/, 'fakeProvider');
const tick = () => new Promise(resolve => setImmediate(resolve));
const result = overview => Response.json({ summary: {
  overview, topics: [], nextSteps: [], communication: { evidence: [], suggestions: [] },
  depth: { evidence: [], suggestions: [] },
} });
function element(tag) {
  return {
    tag, value: '', dataset: {}, children: [], classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, setAttribute() {}, click() {}, focus() {}, scrollIntoView() {},
    append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; },
    querySelectorAll() { return this.children.filter(x => x.open); },
  };
}
async function fixture() {
  const elements = {}, events = {}, reviews = [], calls = [], timers = new Set(), listeners = new Set();
  const get = id => elements[id] ||= element(id);
  const ctx = vm.createContext({
    AbortController, AbortSignal, crypto, Blob, t: key => key, language: 'zh', translatePage() {},
    matchMedia: () => ({}), storyContext: () => ({ size: 0 }), buildSessionContext: () => '',
    AudioContext: class { async resume() {} async close() {} },
    URL: { createObjectURL(blob) { ctx.download = blob; }, revokeObjectURL() {} },
    setTimeout() {}, setInterval(callback) { timers.add(callback); return callback; }, clearInterval: id => timers.delete(id),
    window: { addEventListener(type, cb) { events[type] = cb; } },
    navigator: { mediaDevices: {
      addEventListener(_, cb) { listeners.add(cb); }, removeEventListener(_, cb) { listeners.delete(cb); },
      getUserMedia() { assert.fail('unexpected microphone access'); },
    } },
    document: { documentElement: { lang: 'zh-CN' }, getElementById: get, querySelector: get, createElement: element, querySelectorAll: () => [] },
    fakeProvider: { Conversation: { async startSession(options) {
      const session = { closed: false, async endSession() { this.closed = true; } };
      calls.push({ options, session }); options.onConversationCreated(session);
      return session;
    } } },
    fetch: async (url, options) => {
      if (url === '/api/speaking/config') return Response.json({ configured: true });
      if (url.startsWith('/speaking/agent-prompt.txt')) return new Response('Example');
      assert.equal(url, '/api/speaking/summary');
      return new Promise((resolve, reject) => reviews.push({ resolve, reject, signal: options.signal, body: JSON.parse(options.body) }));
    },
  });
  vm.runInContext(source + '\nglobalThis.state = () => ({ record, history, pending, conversation, stopping });', ctx);
  await tick();
  return { ctx, get, events, calls, reviews, timers, listeners };
}

test('disconnected session can be reviewed and exported after an immediate new chat', async () => {
  const { ctx, calls, get, reviews } = await fixture();
  await ctx.start(true);
  calls[0].options.onMessage({ source: 'user', message: 'First answer' });
  calls[0].options.onDisconnect({ reason: 'error' });
  assert.equal(get('retry-summary').textContent, '生成这次总结');
  await ctx.start(true);
  calls[1].options.onMessage({ source: 'user', message: 'Second answer' });
  const session = get('history-content').children[0];
  session.open = true;
  const action = session.children.at(-1);
  action.onclick(); action.onclick();
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].body.turns[0].text, 'First answer');
  reviews[0].resolve(result('First review')); await tick();
  assert.equal(ctx.state().history[0].summary.overview, 'First review');
  assert.equal(ctx.state().record.summary, null);
  assert.equal(get('history-content').children[0].open, true);
  get('download').onclick();
  assert.match(await ctx.download.text(), /First answer[\s\S]*First review[\s\S]*Second answer/);
});

test('pagehide and persisted pageshow reset voice without automatic microphone restart', async () => {
  const { ctx, calls, get, events, timers, listeners } = await fixture();
  await ctx.start(true);
  calls[0].options.onMessage({ source: 'user', message: 'Keep me' });
  assert.equal(timers.size, 1);
  events.pagehide();
  assert.equal(calls[0].options.signal.aborted, true);
  assert.ok(calls[0].session.closed);
  assert.equal(timers.size + listeners.size, 0);
  events.pageshow({ persisted: true }); await tick();
  calls[0].options.onModeChange({ mode: 'listening' });
  assert.equal(get('orb').className, 'orb');
  assert.equal(ctx.state().conversation, null);
  assert.equal(get('mute').hidden, true);
  assert.equal(get('start').hidden, false);
  assert.equal(get('retry-summary').hidden, false);
  assert.equal(listeners.size, 1);
  assert.equal(calls.length, 1);
  await ctx.start(true);
  assert.equal(calls.length, 2);
  assert.equal(ctx.state().history[0].turns[0].text, 'Keep me');
});

test('timeouts can be retried and an interrupted request cannot replace a newer review', async () => {
  const { ctx, calls, get, events, reviews } = await fixture();
  await ctx.start(true);
  calls[0].options.onMessage({ source: 'user', message: 'Example' });
  await ctx.stop(undefined, true);
  reviews[0].reject(new DOMException('timeout', 'TimeoutError')); await tick();
  assert.match(get('summary-status').textContent, /超时/);
  get('retry-summary').onclick();
  events.pagehide(); events.pageshow({ persisted: true });
  assert.equal(reviews[1].signal.aborted, true);
  get('retry-summary').onclick();
  reviews[2].resolve(result('Latest')); await tick();
  reviews[1].resolve(result('Stale')); await tick();
  assert.equal(ctx.state().record.summary.overview, 'Latest');
  assert.equal(ctx.state().record.summaryState, 'complete');
});

test('no review is requested for only the host and conversation controls', async () => {
  const { ctx, calls, get, reviews } = await fixture();
  await ctx.start(true);
  calls[0].options.onMessage({ source: 'ai', message: 'Hello' });
  ctx.addTurn('user', 'Prompt', '1', 'control');
  await ctx.stop(undefined, true);
  assert.equal(reviews.length, 0);
  assert.equal(get('retry-summary').hidden, true);
  assert.match(get('summary-status').textContent, /没有记录到你的发言/);
  assert.ok(translations[get('summary-status').textContent]);
});
