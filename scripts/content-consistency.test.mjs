import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import shares from '../functions/_shared/article-share-data.js';
import { articleShareMeta } from '../functions/_shared/article-share.js';
import { onRequest } from '../functions/_middleware.js';
import { publicVideos } from '../functions/api/music/_videos.js';
import { readStories } from '../tools/field-fables/story-music.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const directory = JSON.parse(read('public/toolbox/overview/catalog.json'));
const languages = ['en', 'zh'];

// Read the deployed browser bundle independently of both generators. Stop
// before UI initialization so this test never contacts a service or user store.
const source = read('public/script.js');
const boundary = source.indexOf('const modulePassports =');
assert.ok(boundary > 0, 'Missing public article data boundary');
const runtime = vm.createContext({
  document: { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, body: { classList: { contains: () => false } } },
  window: { location: { pathname: '/', protocol: 'https:' } }, location: { search: '' }, URLSearchParams,
  localStorage: { getItem: () => null, setItem() {} },
});
vm.runInContext(read('public/content/field-fables.js'), runtime, { timeout: 5000 });
vm.runInContext(source.slice(0, boundary), runtime, { timeout: 10000 });

function indexBy(items, key) {
  const index = new Map();
  for (const item of items) {
    const id = item[key];
    assert.ok(id?.trim() && !index.has(id), 'Missing or duplicate ' + key + ' ' + id);
    index.set(id, item);
  }
  return index;
}

const fables = indexBy(runtime.MAPKAI_FIELD_CONCEPT_FABLES, 'id');
const articles = {};
for (const lang of languages) {
  vm.runInContext('currentLanguage = "' + lang + '"', runtime);
  articles[lang] = indexBy(runtime.getAllRateableArticles(), 'href');
}

function checkShares(data) {
  for (const lang of languages) {
    assert.deepEqual(Object.keys(data).sort(), [...articles[lang].keys()].sort(), 'Share routes ' + lang);
    for (const [path, article] of articles[lang]) {
      const expected = { title: article.title, description: article.summary };
      for (const [key, text] of Object.entries(expected)) {
        const label = path + ' ' + lang + ' ' + key;
        assert.ok(text?.trim(), 'Blank ' + label);
        assert.match(text, lang === 'zh' ? /\p{Script=Han}/u : /[A-Za-z]/, label);
        assert.equal(data[path]?.[lang]?.[key], text, label);
      }
    }
  }
}

function checkDirectory(data) {
  const coverage = new Set();
  function checkTitle(path, entry) {
    assert.ok(!coverage.has(path), 'Duplicate overview link ' + path);
    coverage.add(path);
    for (const lang of languages) {
      const article = articles[lang].get(path);
      assert.equal(entry.public, Boolean(article), 'Visibility ' + path);
      if (article) assert.equal(entry.title[lang], article.title, 'Overview title ' + lang + ' ' + path);
    }
  }
  const categories = indexBy(data.categories, 'code');
  const fields = indexBy(data.categories.flatMap(c => c.fields), 'code');
  assert.equal(categories.size, runtime.getKnowledgeAreas().length);
  assert.equal(fields.size, runtime.getKnowledgeFields().length);
  for (const { code } of runtime.getKnowledgeAreas()) {
    const category = categories.get(code);
    const intro = runtime.getSubjectIntroStoryForCategory(code);
    assert.ok(intro && category?.introduction?.ready, 'Missing introduction ' + code);
    assert.equal(category.introduction.id, intro.id);
    checkTitle('/lens-stories/' + intro.id, category.introduction);
    for (const field of category.fields) {
      const liveField = runtime.getFieldById(field.slug);
      assert.equal(liveField?.code, field.code, field.slug);
      assert.ok(liveField.areaId.startsWith(code + '-'), 'Wrong subject ' + field.code);
      for (const story of field.stories) {
        const fable = fables.get(story.id);
        assert.equal(fable?.fieldCode, field.code, story.id);
        assert.equal(story.ready, fable.status === 'approved', story.id);
        assert.equal(story.newer, Boolean(fable.module && fable.moduleZh), 'Version ' + story.id);
        checkTitle('/concept-fables/' + story.id, story);
      }
    }
  }
  for (const id of fables.keys()) assert.ok(coverage.has('/concept-fables/' + id), 'Missing story ' + id);
}

test('overview titles, visibility, field and story links match the live reader', () => {
  checkDirectory(directory);
  assert.ok([...fables.values()].every(f => f.module && f.moduleZh), 'Incomplete bilingual story modules');
});

test('overview story media match the reader and expose only public identifiers', () => {
  const reader = readStories(path => read('public/' + path));
  const films = indexBy(publicVideos(), 'id');
  const recordings = indexBy(directory.songs, 'id');
  const fields = directory.categories.flatMap(category => category.fields);
  const stories = indexBy(fields.flatMap(field => field.stories), 'id');
  assert.equal(stories.size, reader.size);
  for (const field of fields) {
    for (const story of field.stories) {
      const { id, themeSongId, relatedSongIds, filmId } = story;
      const music = reader.get(id).music;
      const theme = story.public ? music.theme?.id ?? null : null;
      const related = story.public ? music.related.map(song => song.id).filter(songId => songId !== theme) : [];
      assert.equal(themeSongId, theme, 'Theme ' + id);
      assert.deepEqual(relatedSongIds, related, 'Related songs ' + id);
      assert.equal(filmId, story.public ? music.video?.id ?? null : null, 'Music video ' + id);
      if (filmId !== null) assert.ok(films.has(filmId), 'Unavailable music video ' + id);
      if (themeSongId !== null) assert.ok(field.fieldSongIds.includes(themeSongId), 'Missing field theme ' + id);
      const songIds = themeSongId === null ? relatedSongIds : [themeSongId, ...relatedSongIds];
      assert.equal(new Set(songIds).size, songIds.length, 'Duplicate recording ' + id);
      for (const songId of songIds) assert.ok(recordings.has(songId), 'Unavailable recording ' + id);
      assert.deepEqual(Object.keys(story).sort(), [
        'concept', 'filmId', 'id', 'newer', 'public', 'ready', 'relatedSongIds', 'themeSongId', 'title',
      ], 'Unexpected story metadata ' + id);
    }
  }
});

test('share routes, titles and descriptions match published articles in both languages', () => {
  checkShares(shares);
});

test('the consistency check rejects stale content and duplicate links', () => {
  const badShares = structuredClone(shares);
  const path = '/concept-fables/0011-prerequisite-structure';
  badShares[path].zh.description = badShares[path].en.description;
  assert.throws(() => checkShares(badShares), /zh description/);
  const badDirectory = structuredClone(directory);
  const stories = badDirectory.categories[0].fields[0].stories;
  stories[0].title.en = 'Stale overview title';
  assert.throws(() => checkDirectory(badDirectory), /Overview title en/);
  stories[0] = stories[1];
  assert.throws(() => checkDirectory(badDirectory), /Duplicate overview link/);
});

test('overview preserves the current recording catalog and mirrored content', () => {
  const digest = value => createHash('sha256').update(value).digest('hex');
  for (const path of ['content/field-fables.js', 'music/song-catalog.json', 'toolbox/overview/catalog.json', 'toolbox/overview/app.js']) {
    assert.equal(digest(read(path)), digest(read('public/' + path)), path);
  }
  const recordings = indexBy(JSON.parse(read('public/music/song-catalog.json')).songs, 'id');
  const projected = indexBy(directory.songs, 'id');
  assert.equal(projected.size, recordings.size);
  for (const [id, song] of recordings) {
    assert.equal(projected.get(id)?.title, song.songName, id);
    assert.equal(projected.get(id).number, song.numberLabel, id);
  }
});

test('all overview pages reference the same freshly built catalog, style and module', () => {
  const hash = createHash('sha256').update(JSON.stringify(directory));
  for (const file of ['app.js', 'graph.js', 'layout.js', 'link-routing.js', 'styles.css', 'index.html', 'english.json']) {
    hash.update(read('toolbox/overview/' + file));
  }
  const revision = hash.digest('hex').slice(0, 12);
  for (const prefix of ['', 'en/', 'zh/']) {
    const html = read('public/toolbox/overview/' + prefix + 'index.html');
    assert.ok(html.includes('data-catalog-revision="' + revision + '"'), prefix + 'catalog revision');
    for (const file of ['app.js', 'styles.css']) {
      assert.ok(html.includes('/toolbox/overview/' + file + '?v=' + revision + '"'), prefix + file);
    }
  }
});

test('initial article HTML uses the reader title, canonical URL and social previews', t => {
  const html = read('public/index.html');
  const path = '/concept-fables/0011-prerequisite-structure';
  const values = new Map();
  // Run the actual middleware handlers against selectors present in the shipped HTML.
  class Rewriter {
    on(selectors, handler) {
      for (const selector of selectors.split(', ')) {
        const attr = selector.match(/\[(.+)\]/)?.[1];
        assert.ok(html.includes(attr || '<' + selector), 'Missing share tag ' + selector);
        handler.element({
          setInnerContent(text) { values.set(selector, text); },
          setAttribute(key, text) { values.set(selector + ':' + key, text); },
          remove() { values.set(selector, "removed"); },
          append() {},
        });
      }
      return this;
    }
    transform(response) { return response; }
  }
  const previous = globalThis.HTMLRewriter;
  t.after(() => { if (previous) globalThis.HTMLRewriter = previous; else delete globalThis.HTMLRewriter; });
  globalThis.HTMLRewriter = Rewriter;
  for (const lang of languages) {
    values.clear();
    const url = new URL('https://www.mapkai.com' + path + '?lang=' + lang);
    articleShareMeta(new Response(html, { headers: { 'Content-Type': 'text/html' } }), url);
    assert.equal(values.get('script[type="application/ld+json"]'), 'removed');
    const article = articles[lang].get(path);
    for (const key of ['title', 'meta[property="og:title"]:content', 'meta[name="twitter:title"]:content']) {
      assert.equal(values.get(key), article.title + ' · MapKAI', key);
    }
    for (const key of ['meta[name="description"]:content', 'meta[property="og:description"]:content', 'meta[name="twitter:description"]:content']) {
      assert.equal(values.get(key), article.summary, key);
    }
    assert.equal(values.get('link[rel="canonical"]:href'), url.href);
    assert.equal(values.get('meta[property="og:url"]:content'), url.href);
    assert.equal(values.get('html:lang'), lang === 'zh' ? 'zh-CN' : 'en');
  }
});

test('the retired course is absent from the directory and all overview entry points', () => {
  assert.equal(Object.hasOwn(directory, 'course'), false);
  for (const file of ['app.js', 'index.html', 'en/index.html', 'zh/index.html']) {
    assert.doesNotMatch(read('public/toolbox/overview/' + file), /corporate-finance|id="course"|renderCourse|catalog\.course/, file);
  }
});

test('both retired course entrances and ten lessons stay gone while current resources remain available', async () => {
  for (const prefix of ['', '/zh']) {
    for (const suffix of ['', '/day-1', '/day-2', '/day-3', '/day-4', '/day-5']) {
      const path = prefix + '/learning/corporate-finance' + suffix;
      const response = await onRequest({
        request: new Request('https://www.mapkai.com' + path),
        next() { assert.fail('Unexpected fallthrough for ' + path); },
      });
      assert.equal(response.status, 410, path);
    }
  }
  for (const path of ['/learning/emba/fd-context-storyflow/', '/toolbox/', '/fields/0412-finance-banking-and-insurance']) {
    const expected = new Response('Live');
    const actual = await onRequest({ request: new Request('https://www.mapkai.com' + path), next: () => expected });
    assert.equal(actual, expected, path);
  }
});
