import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const appSource = await readFile(new URL('../music/app.js', import.meta.url), 'utf8');
const tempoSource = await readFile(new URL('../music/tempo.js', import.meta.url), 'utf8');
const syncSource = await readFile(new URL('../music/lyrics-sync.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../music/index.html', import.meta.url), 'utf8');
const catalog = [
  { id: '00000000-0000-4000-8000-000000000001', title: '001 First Question - MapKAI - Education - Feedback', subject: 'Education' },
  { id: '00000000-0000-4000-8000-000000000002', title: '002 Second Look - MapKAI - Arts - Context', subject: 'Arts' },
  { id: '00000000-0000-4000-8000-000000000003', title: '048 Before I Guess - MapKAI - Languages - Pragmatics', subject: 'Languages' },
].map(track => ({ ...track, url: `/api/music/audio?id=${track.id}`, language: 'en',
  aiGenerated: true, generationProvider: 'ElevenLabs', filename: 'original.mp3', durationSeconds: 120,
  description: 'A complete original recording.', lyrics: '[Verse]\nThe original line.\n\n[Chorus]\nKeep this ending.', lyricsTiming: [],
}));
const flush = async () => { for (let index = 0; index < 30; index++) await Promise.resolve(); };

// Execute the production app with a small DOM/media model. Tests drive user and
// native media events, not extracted copies of the queue implementation.
function harness({ savedContinuous = null, savedLanguage = 'zh', legacyLanguage = null, requestPage = null, url = 'https://www.mapkai.com/music/', failPlay = false, songs = catalog, audioSession = null, cadence = null, savedSort = 'rank', votesReady = null, initialScores = [], listeningTotals = null } = {}) {
  const trace = [], snapshots = [], requestUrls = [];
  const ids = new Map(), all = [], values = new Map(), scores = new Map(initialScores);
  if (savedContinuous) values.set('mapkaiMusicContinuous.v1', savedContinuous);
  // Media-copy tests choose Chinese explicitly; language-default tests pass null.
  if (savedLanguage !== null) values.set('mapkaiLanguageV3', savedLanguage);
  if (legacyLanguage !== null) {
    values.set('mapkaiLanguageV2', legacyLanguage);
    values.set('mapkaiMusicLanguage', legacyLanguage);
  }
  class Target {
    addEventListener(type, callback) { const callbacks = this.listeners?.get(type) || []; callbacks.push(callback); (this.listeners ||= new Map()).set(type, callbacks); }
    dispatchEvent(event) { trace.push(['event', event.type]); event.target ||= this; for (const callback of [...(this.listeners?.get(event.type) || [])]) callback(event); return true; }
  }
  class Element extends Target {
    constructor(tag) {
      super(); this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.dataset = {};
      this.hidden = false; this.value = ''; this.textContent = ''; this.style = { setProperty() {} };
      this.offsetWidth = 100; this.clientWidth = 300; this.open = false;
      const classes = new Set();
      this.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value),
        toggle: (value, force) => { const next = force ?? !classes.has(value); next ? classes.add(value) : classes.delete(value); } };
      all.push(this);
    }
    set id(value) { this.identifier = value; ids.set(value, this); }
    get id() { return this.identifier; }
    get isConnected() { return Boolean(this.parentNode) || this === document.body; }
    append(...items) { for (const item of items) { item.remove(); item.parentNode = this; this.children.push(item); } }
    insertBefore(item, before) { if (item === before) return; item.remove(); const index = before ? this.children.indexOf(before) : -1; item.parentNode = this; this.children.splice(index < 0 ? this.children.length : index, 0, item); }
    replaceChildren(...items) { for (const item of [...this.children]) item.remove(); this.append(...items); }
    remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }
    set hidden(value) { this.hiddenValue = value; trace.push(['dom', 'hidden']); }
    get hidden() { return this.hiddenValue; }
    setAttribute(name, value) { trace.push(['dom', 'attribute']); this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    get options() { return this.children; }
    focus() { document.activeElement = this; }
    select() {}
    reset() {}
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatchEvent({ type: 'close' }); }
  }
  class Audio extends Element {
    constructor() { super('audio'); this.paused = true; this.ended = false; this.error = null; this.readyState = 0; this.duration = NaN; this.currentTime = 0; this.volume = 1; this.playCalls = 0; this.loadCalls = 0; this.pauseCalls = 0; }
    set src(value) { trace.push(['src', value]); this.source = value; this.ended = false; this.error = null; this.currentTime = 0; this.readyState = 0; this.duration = NaN; }
    get src() { return this.source || ''; }
    event(type) { this.dispatchEvent({ type, target: this }); }
    play() {
      this.playCalls++; trace.push(['play', this.src]);
      if (failPlay) return Promise.reject(Object.assign(new Error('Playback requires a gesture'), { name: 'NotAllowedError' }));
      this.paused = false; this.ended = false;
      const gate = this.nextPlay; this.nextPlay = null;
      queueMicrotask(() => { this.event('play'); if (!gate) this.event('playing'); }); return gate?.promise || Promise.resolve();
    }
    pause() { this.pauseCalls++; trace.push(['pause']); const changed = !this.paused; this.paused = true; if (changed) queueMicrotask(() => this.event('pause')); }
    load() { this.loadCalls++; trace.push(['load']); this.paused = true; this.readyState = 0; this.currentTime = 0; this.ended = false; this.error = null; }
    metadata() { this.readyState = 4; this.duration = 120; this.event('loadedmetadata'); }
    finish() { this.paused = true; this.ended = true; this.currentTime = this.duration; this.event('ended'); }
  }
  const document = new Target(); document.body = new Element('body'); document.documentElement = new Element('html');
  document.createElement = tag => tag === 'audio' ? new Audio() : new Element(tag);
  document.createElementNS = (_, tag) => new Element(tag);
  for (const match of html.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"([^>]*)>/g)) {
    const element = document.createElement(match[1]); element.id = match[2]; element.hidden = /\bhidden\b/.test(match[3]); document.body.append(element);
  }
  ids.get('song-sort').value = savedSort;
  ids.get('song-file').files = [];
  ids.get('upload-form').querySelectorAll = () => [ids.get('publish-song'), ids.get('owner-logout')];
  const allSubjects = new Element('option'); allSubjects.value = ''; ids.get('subject-filter').append(allSubjects);
  const brand = new Element('a'), description = new Element('meta'), backLink = new Element('a');
  const languageButtons = ['en', 'zh'].map(language => { const button = new Element('button'); button.dataset.language = language; return button; });
  document.querySelector = selector => selector === '.brand' ? brand : selector === 'meta[name=description]' ? description : selector === '.back-link' ? backLink : null;
  document.querySelectorAll = selector => selector === '[data-language]' ? languageButtons : [];
  document.getElementById = id => ids.get(id) || null;
  const window = new Target();
  const location = { href: url, origin: new URL(url).origin };
  const history = { state: { route: '/music/' }, replaceState(state, title, target) { this.state = state; location.href = new URL(target, location.href).href; } };
  let preferenceListener, currentSongs = songs, fetchCalls = 0;
  const preferences = {
    get: id => ({ known: true, likes: Math.max(0, scores.get(id) || 0), dislikes: Math.max(0, -(scores.get(id) || 0)), score: scores.get(id) || 0, pending: false }),
    status: () => ({ loaded: true, sessionRecovery: true }),
    compare: (a, b) => (scores.get(b.id) || 0) - (scores.get(a.id) || 0) || Number(a.title.slice(0, 3)) - Number(b.title.slice(0, 3)),
    subscribe: callback => { preferenceListener = callback; }, refresh: () => votesReady, vote() {},
  };
  const context = vm.createContext({ window, document, URL, Event: class { constructor(type) { this.type = type; } },
    location, history,
    navigator: audioSession ? { audioSession } : {},
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
    MapKAIMusicCadence: cadence,
    MapKAIMusicPreferences: preferences,
    MapKAIMusicListening: listeningTotals && {
      createTracker: () => ({ select() {} }), status: () => ({ loaded: true }),
      get: id => ({ id, starts: 0, listens: 0, completions: 0, skips: 0, earlySkips: 0, listenedMs: 0, ...listeningTotals[id] }),
      subscribe() {}, refresh() {},
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0' }),
    AbortController, AbortSignal, setTimeout, clearTimeout, queueMicrotask,
    fetch: async (url, options) => {
      requestUrls.push(url);
      const data = requestPage ? await requestPage(url, fetchCalls++, options) : { tracks: currentSongs, nextCursor: null };
      const status = data.status || 200;
      return { ok: status === 200, status, json: async () => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(data))})`, context) };
    },
  });
  vm.runInContext(syncSource, context, { filename: 'music/lyrics-sync.js' });
  vm.runInContext(tempoSource, context, { filename: 'music/tempo.js' });
  vm.runInContext(appSource, context, { filename: 'music/app.js' });
  window.addEventListener('mapkai:music-update', () => snapshots.push(window.MapKAIMusicPage.snapshot()));
  return {
    trace, snapshots, location, history, backLink, requestUrls,
    language: () => document.documentElement.lang,
    chooseLanguage: language => languageButtons.find(button => button.dataset.language === language).dispatchEvent({ type: 'click' }),
    delayNext: () => { let resolve, reject; const gate = { promise: new Promise((done, fail) => { resolve = done; reject = fail; }), resolve: value => resolve(value), reject: value => reject(value) }; window.MapKAIMusicPage.snapshot().audio.nextPlay = gate; return gate; },
    visibility: value => { document.visibilityState = value; document.dispatchEvent({ type: 'visibilitychange' }); },
    foreignPlay: () => { const audio = new Audio(); audio.paused = false; document.dispatchEvent({ type: 'play', target: audio }); return audio; },
    pagehide: () => window.dispatchEvent({ type: 'pagehide' }),
    page: window.MapKAIMusicPage, element: id => ids.get(id), rows: () => ids.get('tracks').children,
    allAudio: () => all.filter(element => element.tagName === 'AUDIO'),
    click: element => (element.className === 'track-button' ? element.children.find(child => child.className === 'track-play-button') : element).dispatchEvent({ type: 'click' }),
    input: (id, value, event = 'input') => { const element = ids.get(id); element.value = value; element.dispatchEvent({ type: event }); },
    rank: (id, score) => { scores.set(id, score); preferenceListener(); },
    setSongs: next => { currentSongs = next; }, values,
    details: row => row.children.find(element => element.className === 'track-details'),
    original: row => row.children.find(element => element.className === 'track-details').children[1].children.find(element => element.className === 'track-original-lyrics').children[1],
  };
}

test('music defaults to English for new visitors and ignores legacy Chinese preferences', async () => {
  for (const legacyLanguage of [null, 'zh']) {
    const h = harness({ savedLanguage: null, legacyLanguage }); await flush();
    assert.equal(h.language(), 'en');
    assert.equal(h.values.get('mapkaiLanguageV3'), 'en');
    assert.equal(h.backLink.href, '/toolbox/en/');
  }
});

test('music honors current language preferences and explicit URL language wins', async () => {
  const saved = harness({ savedLanguage: 'zh' }); await flush();
  assert.equal(saved.language(), 'zh-CN');
  assert.equal(saved.backLink.href, '/toolbox/');
  for (const [savedLanguage, requestedLanguage, expected] of [['zh', 'en', 'en'], ['en', 'zh', 'zh-CN']]) {
    const h = harness({ savedLanguage, url: `https://www.mapkai.com/music/?lang=${requestedLanguage}` }); await flush();
    assert.equal(h.language(), expected);
    assert.equal(h.values.get('mapkaiLanguageV3'), requestedLanguage);
  }
});

test('music language switching preserves other URL parameters, fragment, and history state', async () => {
  const h = harness({ url: 'https://www.mapkai.com/music/?lang=en&filter=running#songs' }); await flush();
  const previousState = h.history.state;
  h.chooseLanguage('zh');
  assert.equal(h.language(), 'zh-CN');
  assert.equal(h.location.href, 'https://www.mapkai.com/music/?lang=zh&filter=running#songs');
  assert.equal(h.values.get('mapkaiLanguageV3'), 'zh');
  assert.equal(h.history.state, previousState);
});

test('Studio waits for top-level verification or honors a completed owner login', async () => {
  for (const requiresVerification of [true, false]) {
    const calls = [];
    const h = harness({ requestPage: (url, _, options) => {
      if (url !== '/api/music/auth') return { tracks: catalog, nextCursor: null };
      if (!options.method) return { owner: false, uploadConfigured: true };
      calls.push(options);
      return requiresVerification ? { requiresVerification } : { owner: true, uploadConfigured: true };
    } });
    await flush();
    assert.equal(h.requestUrls.includes('/api/music/auth'), false);
    const destinations = [];
    h.location.assign = url => destinations.push(url);
    h.click(h.element('manage-music')); await flush();
    assert.equal(h.element('owner-form').hidden, false);
    h.element('owner-code').value = 'synthetic-only';
    h.element('owner-form').dispatchEvent({ type: 'submit', preventDefault() {} });
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].credentials, 'same-origin');
    assert.deepEqual(JSON.parse(calls[0].body), { code: 'synthetic-only' });
    assert.equal(h.element('owner-code').value, '');
    assert.deepEqual(destinations, requiresVerification ? ['/api/founder/confirm'] : []);
    assert.equal(h.element('upload-form').hidden, requiresVerification);
  }
});

test('Studio return checks the session and all-device sign-out keeps the public player running', async () => {
  const calls = [];
  const h = harness({ url: 'https://www.mapkai.com/music/?studio=1&lang=en#songs', requestPage: (url, _, options) => {
    if (url === '/api/music/auth') return { owner: true, uploadConfigured: true };
    if (url === '/api/founder/logout') { calls.push(options); return { ok: calls.length > 1 }; }
    return { tracks: catalog, nextCursor: null };
  } });
  await flush();
  assert.equal(h.location.href, 'https://www.mapkai.com/music/?lang=en#songs');
  assert.equal(h.element('music-studio').open, true);
  assert.equal(h.element('upload-form').hidden, false);
  h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio;
  audio.currentTime = 31;
  h.click(h.element('owner-logout')); await flush();
  assert.equal(h.element('upload-form').hidden, false);
  assert.equal(h.element('upload-status').dataset.kind, 'error');
  h.element('selected-file').textContent = 'demo.mp3';
  h.click(h.element('owner-logout')); await flush();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].credentials, 'same-origin');
  assert.equal(calls[1].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[1].body), { all: true });
  assert.equal(h.element('selected-file').textContent, '');
  assert.equal(h.element('upload-form').hidden, true);
  assert.equal(h.element('owner-form').hidden, false);
  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 31);
});

test('loading the library does not start audio and creates only preview plus one queue player', async () => {
  const h = harness(); await flush();
  assert.equal(h.page.snapshot().loaded, true);
  assert.equal(h.rows().length, 3);
  assert.equal(h.allAudio().length, 2);
  assert.equal(h.allAudio().reduce((sum, audio) => sum + audio.playCalls, 0), 0);
});

test('positive listening rates below one percent remain visible while true zeroes and ordinary rates retain their meaning', async () => {
  const h = harness({ listeningTotals: {
    [catalog[0].id]: { starts: 1000, listens: 10, completions: 1, skips: 9 },
    [catalog[1].id]: { starts: 1000, listens: 10, completions: 0, skips: 10 },
    [catalog[2].id]: { starts: 3, listens: 1, completions: 1, skips: 2 },
  } });
  await flush();
  const summaries = h.rows().map(row => row.children.find(element => element.className === 'track-listening').textContent);
  assert.equal(summaries[0], '收听 10 · 听完 <1% · 切歌 <1%');
  assert.equal(summaries[1], '收听 10 · 听完 0% · 切歌 1%');
  assert.equal(summaries[2], '收听 1 · 听完 33% · 切歌 67%');
  const noStarts = harness({ listeningTotals: {} }); await flush();
  assert.equal(noStarts.rows()[0].children.find(element => element.className === 'track-listening').textContent, '收听 0 · 听完 — · 切歌 —');
});

test('opening the library resets a restored sort and play-all starts with the most popular song', async () => {
  const h = harness({ savedSort: 'number', initialScores: [[catalog[2].id, 4], [catalog[0].id, -1]] });
  await flush();
  assert.equal(h.element('song-sort').value, 'rank');
  assert.deepEqual(h.rows().map(row => row.id), [catalog[2], catalog[1], catalog[0]].map(track => `song-${track.id}`));
  h.click(h.element('play-all')); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[2].id);
  h.page.move(1); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[1].id);
});

test('the initial queue waits for shared votes instead of briefly showing number order', async () => {
  let finishVotes;
  const votesReady = new Promise(resolve => { finishVotes = resolve; });
  const h = harness({ votesReady }); await flush();
  assert.equal(h.page.snapshot().loaded, false);
  assert.equal(h.rows().length, 0);
  h.rank(catalog[2].id, 8);
  finishVotes(true); await flush();
  assert.equal(h.page.snapshot().loaded, true);
  assert.equal(h.rows()[0].id, `song-${catalog[2].id}`);
});

test('unavailable initial votes still leave the library playable', async () => {
  const h = harness({ votesReady: Promise.resolve(false) }); await flush();
  assert.equal(h.rows().length, catalog.length);
  h.click(h.element('play-all')); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[0].id);
});

test('choosing any row continues to the next song using the same media element', async () => {
  const h = harness(); await flush(); h.click(h.rows()[1].children[0]); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.finish(); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[2].id);
  assert.equal(h.page.snapshot().audio, audio);
  assert.equal(audio.paused, false);
  assert.equal(audio.src, `https://www.mapkai.com${catalog[2].url}`);
});

test('last song wraps to first and manual previous/next also wrap', async () => {
  const h = harness(); await flush(); h.page.play(catalog[2].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.finish(); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[0].id);
  h.page.move(-1); await flush(); assert.equal(h.page.snapshot().track.id, catalog[2].id);
  h.page.move(1); await flush(); assert.equal(h.page.snapshot().track.id, catalog[0].id);
});

test('a one-song queue repeats on its existing player', async () => {
  const h = harness({ songs: [catalog[0]] }); await flush(); h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.finish(); await flush();
  assert.equal(audio.paused, false); assert.equal(audio.currentTime, 0); assert.equal(audio.playCalls, 2);
});

test('turning continuous playback off is persistent and stops at the end', async () => {
  const h = harness({ savedContinuous: 'off' }); await flush(); h.page.play(catalog[1].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.finish(); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[1].id); assert.equal(audio.paused, true);
  const checkbox = h.element('continuous-play'); checkbox.checked = true; checkbox.dispatchEvent({ type: 'change' });
  assert.equal(h.values.get('mapkaiMusicContinuous.v1'), 'on');
});

test('search and subject filters find songs without pausing, seeking, or shrinking the active queue', async () => {
  const h = harness(); await flush(); h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 32;
  h.input('song-search', '048 pragmatics'); h.input('subject-filter', 'Languages', 'change');
  assert.equal(h.rows().filter(row => !row.hidden).length, 1);
  assert.equal(audio.paused, false); assert.equal(audio.currentTime, 32);
  audio.finish(); await flush(); assert.equal(h.page.snapshot().track.id, catalog[1].id);
  h.input('song-search', ''); h.input('subject-filter', '', 'change');
  assert.equal(h.rows().filter(row => !row.hidden).length, 3); assert.equal(audio.paused, false);
});

test('BPM estimates and ambiguity appear on rows; near-180 filtering composes without changing playback', async () => {
  const estimate = { bpmCandidates: [90, 180], confidence: 'strong', metricalAmbiguity: true,
    sectionAmbiguity: false, near180: true, analyzedAt: '2026-10-18' };
  const songs = catalog.map((track, index) => ({ ...track, tempoEstimate: index === 0 ? estimate : index === 1
    ? { ...estimate, bpmCandidates: [95, 190], near180: false }
    : { ...estimate, bpmCandidates: [172, 344], sectionAmbiguity: true, confidence: 'review' } }));
  const h = harness({ songs }); await flush();
  assert.equal(h.element('song-controls-1-tempo').textContent, '≈90 / 180 BPM · 半/倍速待定');
  assert.match(h.element('song-controls-3-tempo').textContent, /分段待核/);
  h.page.play(catalog[1].id); await flush(); const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 32;
  h.input('tempo-filter', 'near180', 'change');
  assert.equal(h.rows().filter(row => !row.hidden).length, 1);
  assert.equal(audio.paused, false); assert.equal(audio.currentTime, 32);
  h.input('subject-filter', 'Arts', 'change');
  assert.equal(h.rows().filter(row => !row.hidden).length, 0);
  h.input('subject-filter', 'Education', 'change'); h.input('song-search', '001');
  assert.equal(h.rows().filter(row => !row.hidden).length, 1);
  audio.finish(); await flush(); assert.equal(h.page.snapshot().track.id, catalog[2].id);
  assert.equal(h.page.snapshot().audio, audio); assert.equal(audio.paused, false);
  h.click(h.element('clear-search'));
  assert.equal(h.element('tempo-filter').value, ''); assert.equal(h.element('subject-filter').value, '');
  assert.equal(h.element('song-search').value, ''); assert.equal(h.rows().filter(row => !row.hidden).length, 3);
});

test('missing or invalid BPM estimates stay unknown and creation targets do not pass the tempo filter', async () => {
  const songs = catalog.map(track => ({ ...track, requestedTempoBpm: 180, tempoEstimate: { bpmCandidates: [180] } }));
  const h = harness({ songs }); await flush();
  assert.equal(h.element('song-controls-1-tempo').textContent, 'BPM 待检测');
  h.input('tempo-filter', 'near180', 'change');
  assert.equal(h.rows().filter(row => !row.hidden).length, 0);
});

test('selecting a one-result search retains the complete library queue', async () => {
  const h = harness(); await flush(); h.input('song-search', '048'); h.click(h.rows()[2].children[0]); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.finish(); await flush();
  assert.equal(h.page.snapshot().track.id, catalog[0].id);
});

test('shared vote reorder and number sorting preserve selection, audio node, time, and originals', async () => {
  const h = harness(); await flush(); h.page.play(catalog[1].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 42;
  h.rank(catalog[2].id, 5); assert.equal(h.rows()[0].children[0].children[0].textContent, '048');
  h.input('song-sort', 'number', 'change'); assert.equal(h.rows()[0].children[0].children[0].textContent, '001');
  h.input('song-sort', 'newest', 'change'); assert.equal(h.rows()[0].children[0].children[0].textContent, '048');
  assert.equal(h.page.snapshot().track.id, catalog[1].id); assert.equal(h.page.snapshot().audio, audio);
  assert.equal(audio.currentTime, 42); assert.equal(audio.paused, false);
  assert.equal(h.original(h.rows().find(row => row.children[0].children[0].textContent === '002')).textContent, catalog[1].lyrics);
});

test('song detail panels show the song name and complete lyrics and open only one at a time', async () => {
  const h = harness(); await flush();
  assert.equal(h.details(h.rows()[0]).open, false);
  const one = h.details(h.rows()[0]), two = h.details(h.rows()[1]);
  one.open = true; one.dispatchEvent({ type: 'toggle' }); two.open = true; two.dispatchEvent({ type: 'toggle' });
  assert.equal(one.open, false); assert.equal(two.open, true);
  assert.equal(two.children[1].children[0].textContent, 'Second Look');
  assert.equal(h.original(h.rows()[1]).textContent, catalog[1].lyrics);
});

test('removing a different library song never clears the shared playing audio', async () => {
  const h = harness(); await flush(); h.page.play(catalog[1].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 28;
  h.setSongs(catalog.slice(1)); await h.page.load(); await flush();
  assert.equal(h.page.snapshot().audio, audio); assert.equal(audio.paused, false); assert.equal(audio.currentTime, 28);
});

function cadenceHarness(options = {}) {
  const renders = [];
  const cadence = {
    render: (url, { signal }) => new Promise((resolve, reject) => {
      renders.push({ url, signal, finish: () => resolve(new Blob(['audio'], { type: 'audio/wav' })), reject });
    }),
  };
  const h = harness({ ...options, cadence });
  const button = h.element('cadence-toggle');
  return { ...h, renders, toggleCadence: () => h.click(button), button };
}

test('live cadence switches preserve the latest seek, volume, track and single native player', async () => {
  const h = cadenceHarness({ savedContinuous: 'off' }); await flush();
  await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 27; h.page.volume(0.7);
  const original = audio.src;
  assert.equal(h.renders.length, 0);
  h.toggleCadence();
  assert.equal(audio.src, original); assert.equal(audio.paused, false);
  assert.match(h.element('cadence-status').textContent, /正在加入/);
  h.page.seek(500); h.renders[0].finish(); await flush();
  assert.match(audio.src, /^blob:/); assert.equal(h.page.snapshot().pendingPosition, 60);
  audio.metadata(); assert.equal(audio.currentTime, 60); assert.equal(audio.volume, 0.7);
  const mixed = audio.src;
  h.visibility('hidden'); h.rank(catalog[2].id, 100); await h.page.load(); await flush();
  assert.equal(h.page.snapshot().audio, audio); assert.equal(audio.paused, false); assert.equal(audio.src, mixed);
  assert.equal(h.renders.length, 1); assert.equal(h.button.getAttribute('aria-pressed'), 'true');
  h.chooseLanguage('en'); assert.match(h.element('cadence-status').textContent, /lock your screen/);
  audio.currentTime = 68; h.toggleCadence(); await flush(); audio.metadata();
  assert.equal(audio.src, original); assert.equal(audio.currentTime, 68); assert.equal(audio.paused, false);
  assert.equal(h.element('cadence-status').hidden, true); assert.equal(h.renders[0].signal.aborted, true);
});

test('cadence prepared during a pause never resumes playback or starts an adjacent song', async () => {
  const h = cadenceHarness(); await flush(); h.toggleCadence();
  assert.equal(h.renders.length, 0);
  await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 35;
  h.page.pause(); await flush(); h.renders[0].finish(); await flush();
  assert.match(audio.src, /^blob:/); audio.metadata();
  assert.equal(audio.currentTime, 35); assert.equal(audio.paused, true);
  assert.equal(audio.playCalls, 1); assert.equal(h.renders.length, 1);
  h.toggleCadence(); audio.metadata();
  assert.equal(audio.paused, true); assert.equal(audio.currentTime, 35); assert.equal(audio.playCalls, 1);
});

test('hidden continuous playback hands a prepared mix to the same player synchronously', async () => {
  const h = cadenceHarness(); await flush(); h.toggleCadence();
  await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); h.renders[0].finish(); await flush(); audio.metadata();
  const first = audio.src; assert.match(first, /^blob:/);
  assert.ok(h.renders[1].url.endsWith(catalog[1].url));
  h.renders[1].finish(); await flush();
  assert.equal(h.renders.length, 2); assert.equal(audio.src, first);
  h.visibility('hidden'); h.trace.length = 0; audio.finish();
  assert.match(audio.src, /^blob:/); assert.notEqual(audio.src, first);
  assert.deepEqual(h.trace.slice(0, 3), [['event', 'ended'], ['src', audio.src], ['play', audio.src]]);
  assert.equal(h.page.snapshot().track.id, catalog[1].id);
  await flush(); assert.equal(h.renders[0].signal.aborted, true);
  assert.equal(h.renders.length, 3); assert.ok(h.renders[2].url.endsWith(catalog[2].url));
  h.pagehide(); assert.ok(h.renders.every(r => r.signal.aborted));
});

test('rapidly changing songs or disabling cadence rejects stale results, even after re-enabling', async () => {
  const h = cadenceHarness({ savedContinuous: 'off' }); await flush();
  await h.page.play(catalog[0].id); h.toggleCadence();
  await h.page.play(catalog[1].id); await flush();
  const audio = h.page.snapshot().audio;
  h.toggleCadence(); h.toggleCadence();
  assert.equal(h.renders.length, 3);
  assert.ok(h.renders[0].signal.aborted && h.renders[1].signal.aborted);
  h.renders[0].finish(); h.renders[1].reject(new Error('Cancelled')); await flush();
  assert.ok(audio.src.endsWith(catalog[1].url)); assert.equal(audio.paused, false);
  h.renders[2].finish(); await flush();
  assert.match(audio.src, /^blob:/); assert.equal(h.page.snapshot().track.id, catalog[1].id);
  h.pagehide();
});

test('render failure and native decode failure fall back to the original song without a loop', async () => {
  const h = cadenceHarness({ savedContinuous: 'off' }); await flush();
  await h.page.play(catalog[1].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 12;
  const original = audio.src;
  h.toggleCadence(); h.renders[0].reject(new Error('Offline')); await flush();
  assert.equal(audio.src, original); assert.equal(audio.playCalls, 1); assert.equal(audio.paused, false);
  assert.equal(h.button.getAttribute('aria-pressed'), 'false'); assert.match(h.element('cadence-status').textContent, /失败/);
  h.toggleCadence(); h.renders[1].finish(); await flush(); audio.metadata();
  audio.error = { code: 4 }; audio.event('error'); await flush(); audio.metadata();
  assert.equal(audio.src, original); assert.equal(audio.currentTime, 12); assert.equal(audio.paused, false);
  assert.equal(h.button.getAttribute('aria-pressed'), 'false'); assert.equal(h.renders.length, 2);
});

test('a rejected WAV play with no media error resumes the original instead of hanging', async () => {
  const h = cadenceHarness({ savedContinuous: 'off' }); await flush();
  await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 17;
  const original = audio.src;
  h.toggleCadence();
  const gate = h.delayNext();
  h.renders[0].finish(); await flush();
  audio.paused = true;
  gate.reject(Object.assign(new Error('Unsupported WAV'), { name: 'NotSupportedError' }));
  await flush(); audio.metadata();
  assert.equal(audio.src, original); assert.equal(audio.currentTime, 17); assert.equal(audio.paused, false);
  assert.equal(h.page.snapshot().pending, false); assert.equal(h.button.getAttribute('aria-pressed'), 'false');
});

test('bridge restore is paused until toggle and applies the saved position when metadata arrives', async () => {
  const h = harness(); await flush(); h.page.restore(catalog[2].id, 37);
  const audio = h.page.snapshot().audio; assert.equal(audio.playCalls, 0); assert.equal(h.page.snapshot().pendingPosition, 37);
  audio.metadata(); assert.equal(audio.currentTime, 37);
  const play = h.page.toggle(); assert.equal(typeof play?.then, 'function'); await play; await flush();
  assert.equal(audio.currentTime, 37); assert.equal(audio.paused, false);
});

test('browser autoplay denial becomes a recoverable error without an automatic retry loop', async () => {
  const h = harness({ failPlay: true }); await flush(); h.page.play(catalog[0].id); await flush();
  assert.equal(h.page.snapshot().failed, true); assert.equal(h.page.snapshot().pending, false);
  assert.equal(h.page.snapshot().audio.playCalls, 1);
});


test('native pause with ended=true retains continuation intent until the same-task next play request', async () => {
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata();
  const gate = h.delayNext(); const loads = audio.loadCalls, pauses = audio.pauseCalls;
  audio.currentTime = audio.duration; audio.paused = true; audio.ended = true; audio.event('pause');
  assert.equal(h.page.snapshot().playbackIntent, true); assert.equal(h.page.snapshot().advancing, true);
  assert.equal(h.page.snapshot().pending, true);
  h.trace.length = 0;
  audio.ended = true; audio.event('ended');
  const firstNativePlay = h.trace.findIndex(entry => entry[0] === 'play');
  const firstUI = h.trace.findIndex(entry => entry[0] === 'dom' || entry[0] === 'event' && entry[1].startsWith('mapkai:'));
  assert.ok(firstNativePlay >= 0 && firstUI > firstNativePlay, JSON.stringify(h.trace.slice(0, 12)));
  assert.equal(audio.loadCalls, loads); assert.equal(audio.pauseCalls, pauses);
  assert.equal(h.page.snapshot().audio, audio); assert.equal(h.page.snapshot().track.id, catalog[1].id);
  assert.equal(h.page.snapshot().advancing, true); assert.equal(h.page.snapshot().playbackIntent, true);
  await flush(); assert.equal(h.page.snapshot().pending, true);
  gate.resolve(); await flush();
  assert.equal(h.page.snapshot().advancing, false); assert.equal(h.page.snapshot().pending, false);
  assert.equal(audio.paused, false);
});

test('explicit pause during a pending automatic handoff wins over a late play promise', async () => {
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); const gate = h.delayNext();
  audio.finish(); await flush(); assert.equal(h.page.snapshot().advancing, true);
  h.page.pause(); assert.equal(h.page.snapshot().playbackIntent, false); assert.equal(h.page.snapshot().advancing, false);
  // An awkward platform callback must never override a later explicit pause.
  audio.paused = false; gate.resolve(); await flush();
  assert.equal(audio.paused, true); assert.equal(h.page.snapshot().pending, false);
  assert.equal(audio.playCalls, 2);
  audio.currentTime = 120; audio.ended = true; audio.event('ended'); await flush();
  assert.equal(audio.playCalls, 2);
});

test('native pause away from the actual endpoint cancels intent and blocks a later ended advance', async () => {
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 60; audio.paused = true; audio.event('pause');
  assert.equal(h.page.snapshot().playbackIntent, false); assert.equal(h.page.snapshot().advancing, false);
  audio.finish(); await flush(); assert.equal(audio.playCalls, 1); assert.equal(h.page.snapshot().track.id, catalog[0].id);
});

test('hidden and visible events never resume a paused player or create another play request', async () => {
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); h.page.pause(); await flush();
  h.visibility('hidden'); h.visibility('visible'); await flush();
  assert.equal(audio.playCalls, 1); assert.equal(audio.paused, true); assert.equal(h.page.snapshot().playbackIntent, false);
});

test('playback failure during automatic handoff clears intent and does not retry', async () => {
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); const gate = h.delayNext(); audio.finish();
  gate.reject(Object.assign(new Error('Background play denied'), { name: 'NotAllowedError' })); await flush();
  assert.equal(h.page.snapshot().failed, true); assert.equal(h.page.snapshot().playbackIntent, false);
  assert.equal(h.page.snapshot().advancing, false); assert.equal(audio.paused, true); assert.equal(audio.playCalls, 2);
});

function session(initialType = 'auto') {
  let type = initialType; const writes = [];
  return { get type() { return type; }, set type(value) { writes.push(value); type = value; }, writes };
}

test('AudioSession lease starts only for a true play, survives automatic handoff, and restores on pause', async () => {
  const audioSession = session(), h = harness({ audioSession }); await flush();
  assert.deepEqual(audioSession.writes, []);
  await h.page.play(catalog[0].id); await flush(); assert.deepEqual(audioSession.writes, ['playback']);
  const audio = h.page.snapshot().audio; audio.metadata(); const gate = h.delayNext();
  audio.currentTime = 120; audio.paused = true; audio.ended = true; audio.event('pause'); audio.event('ended'); await flush();
  assert.deepEqual(audioSession.writes, ['playback']);
  gate.resolve(); await flush(); h.page.pause();
  assert.deepEqual(audioSession.writes, ['playback', 'auto']);
});

test('AudioSession is optional and a recording session or existing playback ownership is not changed', async () => {
  for (const type of ['play-and-record', 'playback']) {
    const audioSession = session(type), h = harness({ audioSession }); await flush();
    await h.page.play(catalog[0].id); await flush(); h.page.pause();
    assert.deepEqual(audioSession.writes, []); assert.equal(audioSession.type, type);
  }
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush(); h.page.pause();
  assert.equal(h.page.snapshot().failed, false);
});

test('an AudioSession lease does not overwrite a new recording owner, and failure restores its own prior type', async () => {
  const changed = session('ambient'), h = harness({ audioSession: changed }); await flush();
  await h.page.play(catalog[0].id); await flush(); changed.type = 'play-and-record'; h.page.pause();
  assert.deepEqual(changed.writes, ['playback', 'play-and-record']);
  const failed = session('ambient'), rejected = harness({ audioSession: failed, failPlay: true }); await flush();
  await rejected.page.play(catalog[0].id); await flush();
  assert.deepEqual(failed.writes, ['playback', 'ambient']); assert.equal(rejected.page.snapshot().playbackIntent, false);
});

test('foreign media and navigation release the local AudioSession lease and cancel continuation', async () => {
  const audioSession = session(), h = harness({ audioSession }); await flush();
  await h.page.play(catalog[0].id); await flush(); h.foreignPlay(); await flush();
  assert.equal(h.page.snapshot().playbackIntent, false); assert.equal(audioSession.type, 'auto');
  await h.page.play(catalog[1].id); await flush(); h.pagehide();
  assert.equal(h.page.snapshot().playbackIntent, false); assert.equal(audioSession.type, 'auto');
});


test('continuous-off native pause and ended release the lease without an advancing gap', async () => {
  const audioSession = session(), h = harness({ audioSession, savedContinuous: 'off' }); await flush();
  await h.page.play(catalog[0].id); await flush(); const audio = h.page.snapshot().audio; audio.metadata();
  audio.currentTime = 120; audio.paused = true; audio.event('pause');
  assert.equal(h.page.snapshot().advancing, false); assert.equal(h.page.snapshot().playbackIntent, false);
  audio.ended = true; audio.event('ended'); await flush();
  assert.equal(audio.playCalls, 1); assert.deepEqual(audioSession.writes, ['playback', 'auto']);
});

test('an unsupported AudioSession type setter does not prevent ordinary playback or pause', async () => {
  const audioSession = { get type() { return 'auto'; }, set type(_) { throw new Error('Unsupported'); } };
  const h = harness({ audioSession }); await flush(); await h.page.play(catalog[0].id); await flush();
  assert.equal(h.page.snapshot().audio.paused, false); assert.equal(h.page.snapshot().playbackIntent, true);
  h.page.pause(); assert.equal(h.page.snapshot().audio.paused, true);
});


test('a pause at duration without a native ended flag is respected as a stop', async () => {
  const h = harness(); await flush(); await h.page.play(catalog[0].id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = audio.duration;
  audio.paused = true; audio.ended = false; audio.event('pause');
  assert.equal(h.page.snapshot().playbackIntent, false); assert.equal(h.page.snapshot().advancing, false);
  audio.ended = true; audio.event('ended'); await flush(); assert.equal(audio.playCalls, 1);
});

test('Music shows MV captions while preserving full original text and does not start dock audio', async () => {
  const song = { ...catalog[0], lyricCaptions: { text: 'Actually sung…', timing: [{ line: 0, start: 2, end: 4 }], source: 'music-video', approximate: true } };
  const h = harness({ songs: [song] }); await flush(); h.page.play(song.id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata(); audio.currentTime = 2.5; audio.event('timeupdate');
  assert.equal(h.element('playlist-lyric-span').textContent, 'Actually sung…');
  assert.equal(h.element('playlist-caption-note').hidden, false);
  assert.equal(h.original(h.rows()[0]).textContent, song.lyrics);
  assert.equal(h.allAudio().filter(item => !item.paused).length, 1);
  audio.currentTime = 5; audio.event('timeupdate'); assert.equal(h.element('playlist-lyric-span').textContent, '');
});

test('opening lyric settings recalculates overflow after the hidden region gains its full width', async () => {
  const song = { ...catalog[0], lyricCaptions: { text: 'A readable sung line', timing: [{ line: 0, start: 2, end: 4 }], source: 'music-video', approximate: true } };
  const h = harness({ songs: [song] }); await flush(); h.page.play(song.id); await flush();
  const audio = h.page.snapshot().audio; audio.metadata();
  const region = h.element('playlist-lyrics'), span = h.element('playlist-lyric-span');
  region.clientWidth = 0; span.offsetWidth = 180; audio.currentTime = 3; audio.event('timeupdate');
  assert.equal(span.style.transform, 'translateX(-90px)');
  region.clientWidth = 313; h.element('playlist-options').dispatchEvent({ type: 'toggle' });
  assert.equal(span.style.transform, 'translateX(0px)'); assert.equal(audio.paused, false);
});

test('Music page can play one validated recording while the library and initial votes are pending', async () => {
  let finishCatalog, finishVotes;
  const collection = new Promise(resolve => { finishCatalog = resolve; });
  const votesReady = new Promise(resolve => { finishVotes = resolve; });
  const song = catalog[1];
  const h = harness({ votesReady, requestPage: url => url.includes('?id=') ? { track: song } : collection });
  await h.page.ensureTrack(song.id);
  await h.page.play(song.id);
  const audio = h.page.snapshot().audio;
  assert.equal(audio.paused, false);
  assert.equal(h.page.snapshot().loaded, true);
  assert.equal(h.page.snapshot().libraryComplete, false);
  assert.deepEqual(h.requestUrls, ['/api/music/tracks', `/api/music/tracks?id=${song.id}`]);
  audio.metadata(); audio.currentTime = 31;
  finishCatalog({ tracks: catalog }); finishVotes();
  await flush();
  assert.equal(h.page.snapshot().libraryComplete, true);
  assert.equal(h.page.snapshot().audio, audio);
  assert.equal(audio.currentTime, 31);
  assert.equal(audio.playCalls, 1);
});

test('Music page keeps 200 songs through a page-five failure and resumes at its cursor', async () => {
  const songs = Array.from({ length: 247 }, (_, index) => {
    const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
    return { ...catalog[0], id, url: `/api/music/audio?id=${id}`, title: `${String(index + 1).padStart(3, '0')} Song` };
  });
  const h = harness({ requestPage: (url, index) => {
    if (index === 4) return { status: 503 };
    const offset = Number(new URL(url, 'https://www.mapkai.com').searchParams.get('cursor') || '0');
    return { tracks: songs.slice(offset, offset + 50), nextCursor: offset < 200 ? String(offset + 50) : null };
  } });
  assert.equal(await h.page.load(), false);
  assert.equal(h.page.snapshot().libraryFailed, true);
  assert.equal(h.page.snapshot().libraryComplete, false);
  assert.equal(h.element('library-error').hidden, false);
  assert.equal(h.rows().length, 200);
  assert.equal(h.element('empty-library').hidden, true);
  await h.page.play(songs[199].id);
  const audio = h.page.snapshot().audio;
  audio.metadata(); audio.currentTime = 48;
  h.click(h.element('retry-library'));
  assert.equal(await h.page.load(), true);
  assert.equal(h.page.snapshot().libraryFailed, false);
  assert.equal(h.page.snapshot().libraryComplete, true);
  assert.equal(h.rows().length, 247);
  assert.equal(h.requestUrls.length, 6);
  assert.deepEqual(h.requestUrls.slice(-2), Array(2).fill('/api/music/tracks?cursor=200'));
  assert.equal(h.page.snapshot().audio, audio);
  assert.equal(audio.currentTime, 48);
  assert.equal(audio.paused, false);
  audio.finish(); await flush();
  assert.equal(h.page.snapshot().track.id, songs[200].id);
});

test('a later partial refresh keeps an active recording outside its successful pages', async () => {
  const pages = [{ tracks: catalog }, { tracks: [catalog[0]], nextCursor: 'later' }, { status: 503 },
    { tracks: [catalog[1], catalog[2]], nextCursor: null }];
  const h = harness({ requestPage: () => pages.shift() });
  await h.page.load();
  await h.page.play(catalog[2].id);
  const audio = h.page.snapshot().audio;
  assert.equal(await h.page.load(), false);
  assert.equal(h.page.snapshot().audio, audio);
  assert.equal(h.rows().length, 3);
  assert.equal(audio.paused, false);
  assert.equal(await h.page.load(), true);
  assert.equal(audio.playCalls, 1);
});
