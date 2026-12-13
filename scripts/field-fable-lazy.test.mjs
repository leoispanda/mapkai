import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import shares from '../functions/_shared/article-share-data.js';

const path = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(path(name), 'utf8');
const source = read('public/script.js');
const indexJs = read('public/content/field-fables-index.js');
const bodyDir = 'public/content/field-fable-bodies/';
const body = id => JSON.parse(read(bodyDir + id + '.json'));
const full = {};
vm.runInNewContext(read('content/field-fables.js'), full);
const originals = JSON.parse(JSON.stringify(full.MAPKAI_FIELD_CONCEPT_FABLES));
const [first, second] = originals;

test('public entry points use the index, and each approved article round-trips exactly', () => {
  for (const name of ['index.html', 'public/index.html']) {
    assert.match(read(name), /src="\/content\/field-fables-index\.js\?v=/);
    assert.doesNotMatch(read(name), /field-fables\.js|field-fable-bodies/);
  }
  assert.equal(read('content/field-fables-index.js'), indexJs);
  assert.ok(Buffer.byteLength(indexJs) < Buffer.byteLength(read('content/field-fables.js')) / 10);
  const data = {};
  vm.runInNewContext(indexJs, data);
  const index = data.MAPKAI_FIELD_CONCEPT_FABLES;
  assert.equal(index.length, originals.length);
  assert.deepEqual(readdirSync(path(bodyDir)).filter(file => file.endsWith('.json')).sort(),
    originals.map(article => article.id + '.json').sort());
  originals.forEach((article, i) => {
    const { id } = article;
    const { bodyRevision, ...metadata } = index[i];
    assert.equal(metadata.id, id);
    assert.ok(!('storyParagraphs' in metadata || 'module' in metadata || 'storyBody' in metadata));
    assert.equal(bodyRevision, createHash('sha256').update(JSON.stringify(article)).digest('hex').slice(0, 16));
    assert.deepEqual(body(id), { article, bodyRevision });
  });
});

function reader() {
  const requests = [], ratings = [];
  const blank = () => '';
  const target = {
    querySelector(selector) {
      return selector === '[data-retry-fable]' ? { addEventListener(_, fn) { target.retry = fn; } } : null;
    },
  };
  const ctx = vm.createContext({
    document: { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null,
      body: { classList: { contains: () => false } } },
    window: { location: { pathname: '/', protocol: 'https:' } }, location: { search: '' }, URLSearchParams,
    localStorage: { getItem: () => null, setItem() {} }, setTimeout, clearTimeout, AbortController,
    fetch(url) {
      const request = Promise.withResolvers();
      requests.push({ ...request, url });
      return request.promise;
    },
  });
  vm.runInContext(indexJs, ctx);
  vm.runInContext(source.slice(0, source.indexOf('const modulePassports =')), ctx);
  Object.assign(ctx, {
    escapeHtml: String, resetCategorySongModules: blank, refreshCategorySongModules: blank,
    getConceptFableDetailMetaText: blank, renderStoryDetailHeader: String, renderKnowledgeCrossLinks: blank,
    renderSubjectPractice: blank, renderStoryMusic: blank, renderStoryMusicVideo: blank,
    renderSiblingConceptFables: blank, renderStoryRatingPanel: blank, renderStoryNavigation: blank,
    loadStoryRatingForArticle(id) { ratings.push(id); }, normalizeRoute: String,
  });
  ctx.document.getElementById = id => id === 'conceptFableReader' ? target : null;
  vm.runInContext(source.slice(source.indexOf('const fieldFableRequests ='), source.indexOf('function renderStoryMap()')), ctx);
  vm.runInContext(source.slice(source.indexOf('function renderConceptFableModule('), source.indexOf('const storyThemeSongIds =')), ctx);
  function open(id, lang = 'en') {
    ctx.window.location.pathname = '/concept-fables/' + id;
    vm.runInContext('currentLanguage = ' + JSON.stringify(lang), ctx);
    return ctx.renderConceptFableDetail(id);
  }
  return { ctx, target, requests, ratings, open };
}

test('the lightweight catalog preserves bilingual ratings and sharing metadata without fetching bodies', () => {
  const { ctx, requests } = reader();
  for (const lang of ['en', 'zh']) {
    vm.runInContext('currentLanguage = ' + JSON.stringify(lang), ctx);
    const articles = ctx.getAllRateableArticles();
    assert.equal(articles.length, Object.keys(shares).length);
    for (const { href, title, summary } of articles) {
      assert.deepEqual(shares[href][lang], { title, description: summary });
    }
  }
  assert.equal(requests.length, 0);
});

const response = data => ({ ok: true, json: async () => data });
test('deep link keeps the selected language and coalesces repeated renders during loading', async () => {
  const { target, requests, ratings, open } = reader();
  const en = open(first.id);
  assert.match(target.innerHTML, /Loading story/);
  const zh = open(first.id, 'zh');
  assert.match(target.innerHTML, /正在加载故事/);
  assert.equal(requests.length, 1);
  const payload = body(first.id);
  assert.equal(requests[0].url, '/content/field-fable-bodies/' + first.id + '.json?v=' + payload.bodyRevision);
  requests[0].resolve(response(payload));
  await Promise.all([en, zh]);
  assert.ok(target.innerHTML.includes(first.storyParagraphsZh[0]));
  assert.deepEqual(ratings, ['concept-fable:' + first.id]);
  await open(first.id);
  assert.ok(target.innerHTML.includes(first.storyParagraphs[0]));
  assert.equal(requests.length, 1);
});

test('out-of-order responses and leaving the reader cannot replace the current page or load stale ratings', async () => {
  const { ctx, target, requests, ratings, open } = reader();
  const a = open(first.id), b = open(second.id);
  requests[1].resolve(response(body(second.id)));
  await b;
  requests[0].resolve(response(body(first.id)));
  await a;
  assert.ok(target.innerHTML.includes(second.storyParagraphs[0]));
  await open(first.id);
  assert.ok(target.innerHTML.includes(first.storyParagraphs[0]));
  const c = open(originals[2].id);
  ctx.window.location.pathname = '/';
  target.innerHTML = 'left';
  requests[2].resolve({ ok: false });
  await c;
  assert.equal(target.innerHTML, 'left');
  assert.deepEqual(ratings, [second, first].map(article => 'concept-fable:' + article.id));
});

test('HTTP errors, mismatched revisions and wrong articles allow a fresh retry', async () => {
  const { target, requests, ratings, open } = reader();
  const payload = body(first.id);
  let pending = open(first.id, 'zh');
  for (const invalid of [{ ok: false }, response({ ...payload, bodyRevision: 'stale' }), response({ ...payload, article: second })]) {
    requests.at(-1).resolve(invalid);
    await pending;
    assert.match(target.innerHTML, /重试/);
    assert.deepEqual(ratings, []);
    pending = target.retry();
  }
  assert.equal(requests.length, 4);
  requests.at(-1).resolve(response(payload));
  await pending;
  assert.ok(target.innerHTML.includes(first.storyParagraphsZh[0]));
});

test('the story reader displays the complete learning material in both languages', async () => {
  const { ctx, target } = reader();
  for (const lang of ['en', 'zh']) {
    vm.runInContext('currentLanguage = ' + JSON.stringify(lang), ctx);
    const suffix = lang === 'zh' ? 'Zh' : '';
    for (const { id } of originals) {
      const { article } = body(id);
      ctx.window.location.pathname = '/concept-fables/' + id;
      ctx.renderConceptFableDetail(id, article);
      const html = target.innerHTML;
      const m = article['module' + suffix];
      const refs = article['references' + suffix];
      assert.ok(html.includes('class="concept-module-diagram"'), id);
      assert.equal(html.split('class="concept-module-step-number"').length - 1, m.diagramSteps.length, id);
      assert.ok(html.includes('class="concept-module-mapping"'), id);
      assert.ok(html.includes('class="concept-module-boundary-grid"'), id);
      assert.ok(html.includes('class="concept-module-references"'), id);
      for (const value of [m.intro, m.diagramTitle, ...m.diagramSteps, ...m.diagramStepNotes,
        ...m.mapping, m.boundary, m.reflection, ...refs.flatMap(r => [r.citation, r.url, r.use])]) {
        assert.ok(value.trim() && html.includes(value), id + ' ' + lang + ' missing ' + value);
      }
    }
  }
});
