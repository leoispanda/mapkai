import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { findVideoQuality } from '../functions/api/music/_videos.js';

const source = await readFile(new URL('../script.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const ledger = JSON.parse(await readFile(new URL('../music/song-catalog.json', import.meta.url), 'utf8'));
const storyData = {};
vm.runInNewContext(await readFile(new URL('../content/field-fables.js', import.meta.url), 'utf8'), storyData);
const stories = Array.from(storyData.MAPKAI_FIELD_CONCEPT_FABLES);
const catalogById = new Map(ledger.songs.map(row => [row.id, row]));
function literal(name, array = false) {
  const marker = `const ${name} = `, start = source.indexOf(marker);
  const end = source.indexOf(array ? '\n];' : '\n};', start);
  assert.ok(start >= 0 && end > start, `Missing application data ${name}`);
  return vm.runInNewContext(`(${source.slice(start + marker.length, end + 2)})`, { readiness: { classified: 'Classified' } });
}
function handler(name) {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^\\}`, 'm'));
  assert.ok(match, `Missing application handler ${name}`); return match[0];
}
const categories = literal('categories', true);
const fields = categories.flatMap(category => category.groups.flatMap(group => group.fields.map(([code, title]) => ({ code, id: code, title }))));
const tracks = Object.fromEntries(['categorySongTracks', 'categoryGroupSongTracks', 'categoryGroupSongEditions',
  'categorySongFieldCodes', 'categoryGroupSongFieldCodes', 'categorySongEditionFieldCodes', 'categorySongSubjectLabels',
  'categorySongTopicLabelsZh'].map(name => [name, literal(name)]));
function harness(language = 'en') {
  const context = vm.createContext({ ...tracks, categories, currentLanguage: language, URLSearchParams,
    renderSubjectPractice: () => '',
    getPublicCategoryTitle: code => `Category ${code}`, getFieldDisplayTitle: field => field.title,
    getCategoryGroupForField: field => {
      const category = categories.find(c => c.groups.some(g => g.fields.some(([code]) => code === field.code)));
      return { category, group: category?.groups.find(g => g.fields.some(([code]) => code === field.code)) };
    },
    escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
  });
  vm.runInContext(['getCategorySongDisplayTitle', 'getCategorySongSubject', 'renderCategorySongButton',
    'renderCategorySongModule', 'getFieldSongs', 'renderFieldSongs', 'buildMapSubjectHref'].map(handler).join('\n'), context);
  return { songs: code => context.getFieldSongs(fields.find(field => field.code === code)),
    render: (code, route = `/fields/${code}`) => context.renderFieldSongs(fields.find(field => field.code === code), route), context };
}
const song = concept => {
  const row = ledger.songs.find(item => item.conceptName === concept && item.number >= 27);
  assert.ok(row, `Missing expected catalog concept ${concept}`); return row;
};

test('category landing pages no longer collect music above the subject navigation', () => {
  const categoryPage = html.slice(html.indexOf('id="categoryDetail"'), html.indexOf('id="lensStoryDetail"'));
  assert.ok(categoryPage.includes('id="categoryTree"'));
  assert.doesNotMatch(categoryPage, /category-music-links|id="categorySong"|id="categoryGroupSongs"|id="categoryCulturalSongs"/);
});

test('subject music follows the taught topic rather than every field in a broad group', () => {
  const h = harness(), rhythm = song('Rhythmic Variation'), visual = song('Visual Analysis');
  assert.ok(h.render('0215').includes(rhythm.id));
  assert.ok(!h.render('0213').includes(rhythm.id));
  assert.ok(!h.render('0212').includes(rhythm.id));
  assert.ok(h.render('0213').includes(visual.id));
  const proportional = song('Proportional Reasoning'), intentions = song('Implementation Intentions');
  assert.ok(h.render('0021').includes(proportional.id));
  assert.ok(!h.render('0031').includes(proportional.id));
  assert.ok(h.render('0031').includes(intentions.id));
  assert.ok(!h.render('0021').includes(intentions.id));
});

test('the original broad-category recordings now appear inside their matching formal subjects', () => {
  const h = harness();
  for (const [concept, code] of [['Literacy and Numeracy', '0021'], ['Scaffolding', '0111'],
    ['Break-even Point', '0411'], ['Thermal Insulation', '0533'], ['Binary Search', '0613'],
    ['Dimensional Tolerance', '0715'], ['Soil Infiltration', '0811'], ['Teach-back', '0913']]) {
    assert.ok(h.render(code).includes(song(concept).id), `${concept} missing from ${code}`);
  }
  assert.ok(!h.render('0611').includes(song('Binary Search').id));
  assert.ok(!h.render('0531').includes(song('Thermal Insulation').id));
});

test('the subject player renders accessible in-place controls in both languages', () => {
  for (const language of ['en', 'zh']) {
    const h = harness(language);
    const markup = h.render('0021');
    assert.match(markup, /class="field-music/);
    assert.ok(markup.includes('data-song-route="/fields/0021"'));
    assert.match(markup, /type="button"[^>]*class="category-song-trigger"/);
    assert.doesNotMatch(markup, /aria-describedby="categoryCompanionTitle"|href="\/share\/song/);
  }
});

test('every displayed subject song has a catalog recording and appears only once per subject', () => {
  const h = harness(), catalogIds = new Set(ledger.songs.map(row => row.id));
  for (const field of fields) {
    const songs = h.songs(field.code), ids = Array.from(songs, row => row.id);
    assert.equal(new Set(ids).size, ids.length, `Duplicate recording in ${field.code}`);
    for (const id of ids) assert.ok(catalogIds.has(id), `Uncatalogued recording ${id} in ${field.code}`);
  }
  assert.equal(h.context.renderFieldSongs(null, '/fields/missing'), '');
});

test('a real field with a slug id plays on both its short code route and full slug route', async () => {
  const h = harness(), context = h.context, target = { innerHTML: '' }, buttons = [], played = [];
  let route = '', state = { id: null, playing: false, pending: false, failed: false };
  Object.assign(context, {
    categorySongRenderToken: 0, categorySongPlaybackToken: 0, categorySongPendingId: null, ownerCulturalSongs: [],
    document: { getElementById: id => id === 'fieldDetailCard' ? target : null, querySelector: () => null,
      querySelectorAll: selector => selector === '[data-category-song-id]' ? buttons : buttons.map(button => button.status) },
    getStoriesForField: () => [], getConnectedFields: () => [], getAreaById: () => null, getNarrowFieldById: () => null,
    getLitFieldCodes: () => new Set(), getFieldCoreConceptFables: () => [], t: key => key,
    renderCategoryVideoPreview: () => {}, normalizeRoute: value => value,
  });
  const dock = { snapshot: () => ({ ...state }), play: async id => {
    played.push(id); state = { id, playing: true, pending: false, failed: false }; return true;
  } };
  context.window = { location: { get pathname() { return route; } }, MapKAIMusicDock: dock };
  context.waitForCategorySongPlayer = () => Promise.resolve(dock);
  vm.runInContext(['makeCoordinateId', 'getFieldById', 'resetCategorySongModules', 'refreshCategorySongModules',
    'playCategorySongModule', 'renderFieldDetail'].map(handler).join('\n'), context);
  const field = { ...fields.find(item => item.code === '0021') };
  field.id = context.makeCoordinateId(field.code, field.title);
  assert.equal(field.id, '0021-literacy-and-numeracy');
  context.knowledgeFields = [field];
  for (const routeKey of [field.code, field.id]) {
    route = `/fields/${routeKey}`;
    state = { id: null, playing: false, pending: false, failed: false };
    buttons.length = 0;
    context.renderFieldDetail(routeKey);
    const markup = target.innerHTML.match(/<button[^>]*data-category-song-id="[^"]+"[^>]*>/)?.[0];
    assert.ok(markup, 'Subject reader should contain a song control');
    const attr = name => markup.match(new RegExp(`${name}="([^"]*)"`))?.[1];
    assert.equal(attr('data-song-route'), route);
    const status = { textContent: '' }, attributes = new Map();
    const button = { dataset: { categorySongId: attr('data-category-song-id'), songCategory: attr('data-song-category'),
      songRoute: attr('data-song-route'), songTitle: attr('data-song-title') }, disabled: false, isConnected: true, status,
      setAttribute: (name, value) => attributes.set(name, value), removeAttribute: name => attributes.delete(name),
      closest: () => ({ querySelector: () => status }) };
    buttons.push(button);
    await context.playCategorySongModule(button);
    assert.equal(played.at(-1), button.dataset.categorySongId);
    assert.equal(played.length, routeKey === field.code ? 1 : 2);
    assert.equal(button.dataset.state, 'playing');
    assert.equal(route, `/fields/${routeKey}`);
  }
});

function storyReader(language) {
  const { context } = harness(language);
  const reader = { innerHTML: '', querySelector: () => null };
  const blank = () => '';
  Object.assign(context, {
    storyThemeSongIds: literal('storyThemeSongIds'), storyRelatedSongs: literal('storyRelatedSongs', true),
    storyMusicVideos: literal('storyMusicVideos'),
    document: { getElementById: id => id === 'conceptFableReader' ? reader : null, querySelector: () => null },
    getConceptFableById: id => stories.find(story => story.id === id),
    getFieldByCode: code => fields.find(field => field.code === code),
    getRatingArticleForConceptFable: () => null, t: key => key, resetCategorySongModules: blank,
    refreshCategorySongModules: blank, getConceptFableDetailMetaText: blank,
    renderStoryDetailHeader: blank, renderKnowledgeCrossLinks: blank, renderConceptFableModule: blank,
    renderSiblingConceptFables: blank, renderStoryRatingPanel: blank, renderStoryNavigation: blank,
  });
  vm.runInContext(['getConceptFableValue', 'getConceptFableList', 'renderStoryMusic', 'renderStoryMusicVideo',
    'renderConceptFableDetail'].map(handler).join('\n'), context);
  return { context, render(id) { context.renderConceptFableDetail(id); return reader.innerHTML; } };
}

function controls(markup) {
  return Array.from(markup.matchAll(/<button\b[^>]*\bdata-category-song-id="[^"]+"[^>]*>/g), ([button]) => {
    const value = name => button.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    return { categorySongId: value('data-category-song-id'), songTitle: value('data-song-title'),
      songRoute: value('data-song-route'), songCategory: value('data-song-category'), songSubject: value('data-song-subject') };
  });
}

test('each configured theme is available in its story and its formal subject', () => {
  const h = harness();
  const byId = new Map(stories.map(story => [story.id, story]));
  for (const [storyId, recordingId] of Object.entries(literal('storyThemeSongIds'))) {
    const story = byId.get(storyId);
    assert.ok(story && catalogById.has(recordingId), storyId);
    assert.equal(h.songs(story.fieldCode).filter(song => song.id === recordingId).length, 1, storyId);
  }
});

test('all story pages render only their own themes and eligible related recordings in both languages', () => {
  const knownStories = new Set(stories.map(story => story.id));
  for (const language of ['zh', 'en']) {
    const h = storyReader(language);
    const { storyThemeSongIds: themes, storyRelatedSongs: related } = h.context;
    for (const [id, trackId] of Object.entries(themes)) {
      assert.ok(knownStories.has(id) && catalogById.has(trackId), `Unknown theme mapping: ${id} / ${trackId}`);
    }
    for (const track of related) {
      assert.equal(track.title, catalogById.get(track.id)?.songName, `Unknown title: ${track.id}`);
      assert.ok(track.storyIds.length > 0, track.title);
      for (const id of track.storyIds) assert.ok(knownStories.has(id), id);
    }
    for (const story of stories) {
      const expected = new Set(related.filter(row => row.storyIds.includes(story.id)).map(row => row.id));
      if (themes[story.id]) expected.add(themes[story.id]);
      const buttons = controls(h.render(story.id));
      assert.deepEqual(buttons.map(b => b.categorySongId).sort(), [...expected].sort(), `${language}: ${story.id}`);
      for (const button of buttons) {
        assert.equal(button.songRoute, '/concept-fables/' + story.id);
        assert.equal(button.songTitle, h.context.escapeHtml(catalogById.get(button.categorySongId).songName));
        if (button.categorySongId !== themes[story.id]) {
          const concept = h.context.getConceptFableValue(story, 'conceptName');
          assert.equal(button.songSubject, h.context.escapeHtml(concept), `${language}: ${story.id}`);
        }
      }
    }
    for (const [id, number] of [['0542-sampling-bias', 31], ['0921-person-centred-care', 19]]) {
      const track = ledger.songs.find(row => row.number === number);
      assert.ok(related.some(row => row.id === track.id && row.storyIds.includes(id)), `Missing ${number} on ${id}`);
      assert.notEqual(themes[id], track.id, `Related track ${number} shown as a dedicated theme`);
      for (const sibling of stories.filter(story => story.fieldCode === id.slice(0, 4) && story.id !== id)) {
        assert.ok(!controls(h.render(sibling.id)).some(button => button.categorySongId === track.id), sibling.id);
      }
    }
  }
});

test('matching theme and related IDs render once while a distinct related song keeps its own heading', () => {
  for (const language of ['zh', 'en']) {
    const h = storyReader(language);
    const id = '0011-prerequisite-structure', theme = catalogById.get(h.context.storyThemeSongIds[id]);
    const other = ledger.songs.find(track => track.number === 31);
    h.context.storyRelatedSongs = [theme, other].map(track => ({ id: track.id, title: track.songName, storyIds: [id] }));
    const sections = [...h.render(id).matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)]
      .map(([, content]) => ({ heading: content.match(/<h2[^>]*>(.*?)<\/h2>/)?.[1], buttons: controls(content) }))
      .filter(section => section.buttons.length);
    assert.equal(sections.length, 2);
    const themeSection = sections.find(s => s.buttons.some(b => b.categorySongId === theme.id));
    const relatedSection = sections.find(s => s.buttons.some(b => b.categorySongId === other.id));
    assert.match(themeSection.heading, language === 'zh' ? /主题曲/ : /theme song/i);
    assert.match(relatedSection.heading, language === 'zh' ? /相关|延伸/ : /related|companion/i);
    assert.equal(themeSection.buttons.length, 1);
    assert.equal(relatedSection.buttons.length, 1);
  }
});

test('a related track from a different subject plays, pauses and resumes on its story page', async () => {
  const h = storyReader('zh'), ctx = h.context, storyId = '0542-sampling-bias';
  const id = ledger.songs.find(song => song.number === 31).id;
  const dataset = controls(h.render(storyId)).find(song => song.categorySongId === id);
  assert.ok(dataset, 'Expected sampling-bias recording from the social sciences catalog');
  const status = { textContent: '' }, calls = [];
  const button = { dataset, disabled: false, isConnected: true, setAttribute() {}, removeAttribute() {},
    closest: () => ({ querySelector: () => status }) };
  let state = { id: null, playing: false };
  const dock = { snapshot: () => state, play: async id => { calls.push(['play', id]); state = { id, playing: true }; return true; },
    pause: id => { calls.push(['pause', id]); state = { id, playing: false }; },
    resume: async id => { calls.push(['resume', id]); state = { id, playing: true }; return true; } };
  const route = '/concept-fables/' + storyId;
  Object.assign(ctx, { window: { location: { pathname: route }, MapKAIMusicDock: dock },
    waitForCategorySongPlayer: () => Promise.resolve(dock), normalizeRoute: value => value,
    ownerCulturalSongs: [], categorySongRenderToken: 0, categorySongPlaybackToken: 0, categorySongPendingId: null });
  ctx.document.querySelectorAll = selector => selector === '[data-category-song-id]' ? [button] : [status];
  vm.runInContext(['playCategorySongModule', 'refreshCategorySongModules'].map(handler).join('\n'), ctx);
  await ctx.playCategorySongModule(button);
  await ctx.playCategorySongModule(button);
  await ctx.playCategorySongModule(button);
  assert.deepEqual(calls, [['play', id], ['pause', id], ['resume', id]]);
  assert.equal(ctx.window.location.pathname, route);
});

test('the four published music videos play on their exact story pages in both languages', () => {
  const expected = new Map([
    ['0321-source-triangulation', 'same-stop'],
    ['0421-burden-of-proof', 'who-has-to-show'],
    ['0542-sampling-bias', 'who-did-we-ask'],
    ['0111-formative-assessment', 'show-me-what-changed-draft-1'],
  ]);
  for (const language of ['zh', 'en']) {
    const h = storyReader(language);
    for (const story of stories) {
      const markup = h.render(story.id);
      const videos = [...markup.matchAll(/<video\b[^>]*>/g)];
      const filmId = expected.get(story.id);
      assert.equal(videos.length, filmId ? 1 : 0, story.id);
      if (!filmId) continue;
      const { video, rendition } = findVideoQuality(filmId);
      assert.equal(rendition.id, 'hd');
      assert.ok(videos[0][0].includes(`src="/api/music/video?id=${filmId}"`));
      assert.ok(videos[0][0].includes(`poster="${video.poster}"`));
      assert.match(videos[0][0], /controls controlslist="nodownload" playsinline preload="none"/);
      assert.doesNotMatch(videos[0][0], /autoplay/);
      assert.ok(markup.includes(`href="/share/film/${filmId}?lang=${language}"`));
      const label = language === 'zh' ? '同概念延伸' : 'The concept in another setting';
      assert.ok(markup.includes(`${label} · ${video.title[language]}`));
      const context = markup.match(/<h2 id="storyMusicVideoTitle">[^<]+<\/h2>\s*<p>([^<]+)<\/p>\s*<div class="mapkai-video-preview-player">/)?.[1];
      const examples = {
        'same-stop': [/主管道.*站台等车/, /heating main.*wait at the stop/],
        'who-has-to-show': [/投影仪.*蓝碗.*照片/, /projector.*broken blue bowl.*photograph/],
        'who-did-we-ask': [/晚排练组.*长椅.*群聊/, /late rehearsal group.*bench.*group chat/],
        'show-me-what-changed-draft-1': [/泥料试样.*杯把.*纸桥/, /clay sample.*cup handle.*paper bridge/],
      };
      assert.match(context ?? '', examples[filmId][language === 'zh' ? 0 : 1], `${language}: ${story.id}`);
    }
  }
});

test('every overview field lists the same recordings as the actual bilingual field buttons', async () => {
  const overview = JSON.parse(await readFile(new URL('../public/toolbox/overview/catalog.json', import.meta.url), 'utf8'));
  const listed = overview.categories.flatMap(category => category.fields);
  assert.equal(listed.length, 80);
  const app = await readFile(new URL('../public/toolbox/overview/app.js', import.meta.url), 'utf8');
  const boundary = app.indexOf('async function initialize()');
  assert.ok(boundary > 0);
  for (const language of ['zh', 'en']) {
    const reader = harness(language);
    const context = vm.createContext({ document: { documentElement: { lang: language } }, overview });
    vm.runInContext(app.slice(0, boundary).replace('export function videoIndex', 'function videoIndex')
      + '\ncatalog = overview; songsById = new Map(overview.songs.map(song => [song.id, song]));', context);
    for (const field of listed) {
      const expected = Array.from(reader.render(field.code).matchAll(/data-category-song-id="([^"]+)"/g), match => match[1]);
      assert.deepEqual(field.fieldSongIds, expected, field.code);
      assert.equal(field.groupSongId, tracks.categoryGroupSongTracks[field.group]?.id || null, field.code);
      const html = context.renderFieldMusic(field);
      const links = Array.from(html.matchAll(/href="\/share\/song\/([^?"]+)\?lang=(zh|en)"/g), match => match[1]);
      assert.deepEqual(links, expected, field.code);
      assert.equal(context.graphSignals(field, true)[0].ready, expected.length > 0, field.code);
      for (const [filter, expectedMatch] of [['music', expected.length > 0], ['missing-music', !expected.length], ['shared-music', Boolean(field.groupSongId)]]) {
        vm.runInContext(`filter = '${filter}'`, context);
        assert.equal(context.passesFilter(field), expectedMatch, field.code + ' ' + filter);
      }
    }
    const example = listed.find(field => field.groupSongId && !field.fieldSongIds.length);
    if (example) {
      const shared = context.groupSong(example);
      context.term = shared.title.toLowerCase();
      vm.runInContext("query = term; filter = 'shared-music'", context);
      assert.equal(context.fieldMatches(example), true);
      vm.runInContext("filter = 'music'", context);
      assert.equal(context.fieldMatches(example), false);
    }
    const field = listed.find(item => item.fieldSongIds.length);
    context.sample = field;
    vm.runInContext("query = fieldSongs(sample)[0].title.toLowerCase()", context);
    assert.equal(context.fieldMatches(field), true);
    vm.runInContext('for (const id of sample.fieldSongIds) songsById.delete(id)', context);
    assert.equal(context.hasFieldMusic(field), false);
    assert.doesNotMatch(context.renderFieldMusic(field), /href=/);
    const legacy = { ...field, fieldSongIds: undefined, songId: field.groupSongId, groupSongId: undefined };
    assert.equal(context.graphSignals(legacy, true)[0].ready, undefined);
  }
});
