import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test, { after } from 'node:test';
import { sqliteBinding } from './fixtures/d1-sqlite.mjs';
import { onRequest as auth } from '../functions/api/music/auth.js';
import { onRequest as tracks } from '../functions/api/music/tracks.js';
import { onRequest as audio } from '../functions/api/music/audio.js';
import { validateAudio } from '../functions/api/music/_audio-validation.js';
import { issueFounderTestCookie } from './fixtures/founder-session.mjs';
import { AUDIO_TYPES, MAX_LYRICS_CHARS, MAX_LYRICS_TIMING_CUES, MAX_LYRICS_TIMING_SECONDS, MAX_MUSIC_UPLOAD_BYTES,
  MAX_TRACK_METADATA_BYTES, TRACK_SCHEMA, audioKey, metadataKey, normalizeLyrics, normalizeLyricsTiming, publicTrack,
  readTrack, safeTrack } from '../functions/api/music/_shared.js';
import { COST_GUARD_KEY, COST_GUARD_LIMITS, R2_OUTCOMES_SCHEMA_SQL } from '../functions/_shared/cost-guard.js';
import { auditedTempoEstimate } from '../functions/api/music/_tempo-estimates.js';

const id = '11111111-1111-4111-8111-111111111111';
const encoder = new TextEncoder();
const mp3Bytes = new Uint8Array(834);
mp3Bytes.set([0xff, 0xfb, 0x90, 0x00], 0);
mp3Bytes.set([0xff, 0xfb, 0x90, 0x00], 417);
const mp3File = () => new File([mp3Bytes], 'First song.mp3', { type: 'audio/mpeg' });

function fixture({ reservationLimit = Infinity, costMissing = false, failPublication = false } = {}) {
  const calls = [];
  const objects = new Map();
  let reserved = 0;
  let uploadedBytes = 0;
  const outcomes = sqliteBinding();
  outcomes.sqlite.exec(R2_OUTCOMES_SCHEMA_SQL);
  after(() => outcomes.sqlite.close());
  const costDatabase = {
    prepare(sql) { return { bind(...values) { return { async first() {
      if (sql.startsWith('INSERT INTO r2_put_outcomes (cycle_start, upload_end, bytes, outcome)')) {
        return outcomes.prepare(sql).bind(...values).first();
      }
      reserved++;
      if (reserved > reservationLimit) return null;
      uploadedBytes += values[4];
      return { guard_key: COST_GUARD_KEY, cycle_start: values[1], class_a_used: reserved,
        class_b_used: reserved, upload_bytes_used: uploadedBytes,
        storage_bytes_reserved: COST_GUARD_LIMITS.initialStorageBytes + uploadedBytes, updated_at: values[6] };
    } }; } }; },
  };
  const database = sqliteBinding();
  after(() => database.sqlite.close());
  const base = object => ({ size: object.bytes.length, etag: object.etag, httpEtag: `"${object.etag}"`, uploaded: new Date(), key: object.key });
  const bucket = {
    async put(key, value, options = {}) {
      calls.push({ operation: 'put', key, options });
      if (failPublication && key.startsWith('music/tracks/')) throw new Error('Provider secrets must not appear in responses.');
      if (options.onlyIf?.etagDoesNotMatch === '*' && objects.has(key)) return null;
      const bytes = value instanceof Blob ? new Uint8Array(await value.arrayBuffer()) : new Uint8Array(value);
      const object = { key, bytes, etag: createHash('md5').update(bytes).digest('hex') };
      objects.set(key, object);
      return base(object);
    },
    async list(options) {
      calls.push({ operation: 'list', options });
      const keys = [...objects.keys()].filter(key => key.startsWith(options.prefix)).sort();
      const offset = options.cursor ? Number(options.cursor) : 0;
      const page = keys.slice(offset, offset + options.limit);
      return { objects: page.map(key => base(objects.get(key))), truncated: offset + page.length < keys.length,
        cursor: offset + page.length < keys.length ? String(offset + page.length) : undefined };
    },
    async head(key) {
      calls.push({ operation: 'head', key });
      const object = objects.get(key);
      return object ? base(object) : null;
    },
    async get(key, options = {}) {
      calls.push({ operation: 'get', key, options });
      const object = objects.get(key);
      if (!object) return null;
      if (options.onlyIf?.etagMatches && options.onlyIf.etagMatches !== object.etag) return base(object);
      const bytes = options.range ? object.bytes.slice(options.range.offset, options.range.offset + options.range.length) : object.bytes;
      return { ...base(object), body: new Blob([bytes]).stream(), json: async () => JSON.parse(new TextDecoder().decode(bytes)) };
    },
  };
  const env = { MAPKAI_FOUNDER_ACCESS_CODE: 'fixture-code-not-real', MAPKAI_DB: database, MAPKAI_REVIEW_MEDIA: bucket,
    ...(!costMissing ? { CLOUDFLARE_COST_DB: costDatabase } : {}) };
  const install = (trackId = id, title = 'First song', metadata = {}) => {
    const bytes = mp3Bytes.slice();
    const objectKey = audioKey(trackId, 'mp3');
    const audioEtag = createHash('md5').update(bytes).digest('hex');
    objects.set(objectKey, { key: objectKey, bytes, etag: audioEtag });
    const track = { schemaVersion: TRACK_SCHEMA, visibility: 'PUBLIC', language: 'en', id: trackId, title, description: '', filename: 'First song.mp3',
      createdAt: '2026-10-11T10:00:00.000Z', extension: 'mp3', contentType: AUDIO_TYPES.mp3, fileSize: bytes.length, objectKey, audioEtag, ...metadata };
    const key = metadataKey(trackId);
    const data = encoder.encode(JSON.stringify(track));
    objects.set(key, { key, bytes: data, etag: createHash('md5').update(data).digest('hex') });
    return track;
  };
  return { env, calls, objects, install, outcomes, reservations: () => reserved, uploadBytes: () => uploadedBytes };
}

async function uploadRequest(env, { owner = true, origin = 'https://www.mapkai.com', file = mp3File(), title = 'First song', description = '', language = 'en', lyrics } = {}) {
  const form = new FormData();
  form.set('file', file);
  form.set('title', title);
  form.set('description', description);
  if (language !== null) form.set('language', language);
  if (lyrics !== undefined) form.set('lyrics', lyrics);
  const cookie = owner ? (await issueFounderTestCookie(env)).split(';')[0] : '';
  return new Request('https://www.mapkai.com/api/music/tracks', { method: 'POST', body: form, headers: { Origin: origin, Cookie: cookie } });
}

test('owner login starts a pending verification and only a full session grants access', async () => {
  const { env } = fixture();
  env.MAPKAI_FOUNDER_ACCESS_AUD = 'a'.repeat(64);
  env.MAPKAI_FOUNDER_ACCESS_EMAIL = 'owner@example.invalid';
  env.MAPKAI_FOUNDER_ACCESS_ISSUER = 'https://test.cloudflareaccess.com';
  const guest = await auth({ request: new Request('https://www.mapkai.com/api/music/auth'), env });
  assert.deepEqual(await guest.json(), { owner: false, uploadConfigured: true });
  const login = await auth({ request: new Request('https://www.mapkai.com/api/music/auth', {
    method: 'POST', headers: { Origin: 'https://www.mapkai.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: env.MAPKAI_FOUNDER_ACCESS_CODE }),
  }), env });
  assert.equal(login.status, 200);
  const body = await login.json();
  assert.deepEqual(body, { requiresVerification: true });
  assert.equal(Object.hasOwn(body, 'token'), false);
  assert.match(login.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax; Secure/);
  const status = cookie => auth({ request: new Request('https://www.mapkai.com/api/music/auth',
    { headers: { Cookie: cookie.split(';')[0] } }), env });
  assert.equal((await (await status(login.headers.get('Set-Cookie'))).json()).owner, false);
  const owner = await status(await issueFounderTestCookie(env));
  assert.equal((await owner.json()).owner, true);
});

test('authentication reports missing upload protection and rate limits guessing', async () => {
  const { env } = fixture({ costMissing: true });
  assert.equal((await (await auth({ request: new Request('https://www.mapkai.com/api/music/auth'), env })).json()).uploadConfigured, false);
  for (let index = 0; index < 6; index++) {
    const response = await auth({ request: new Request('https://www.mapkai.com/api/music/auth', { method: 'POST',
      headers: { Origin: 'https://www.mapkai.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'incorrect' }) }), env });
    assert.equal(response.status, index < 5 ? 401 : 429);
  }
});

test('public and forged-cookie uploads never touch R2 or the cost ledger', async () => {
  const { env, calls, reservations } = fixture();
  const publicResponse = await tracks({ request: await uploadRequest(env, { owner: false }), env });
  assert.equal(publicResponse.status, 401);
  const forged = await uploadRequest(env, { owner: false });
  forged.headers.set('Cookie', 'mapkai_pdc_founder=1.fake');
  assert.equal((await tracks({ request: forged, env })).status, 401);
  const crossSite = await tracks({ request: await uploadRequest(env, { origin: 'https://attacker.example' }), env });
  assert.equal(crossSite.status, 401);
  assert.deepEqual(calls, []);
  assert.equal(reservations(), 0);
});

test('successful song uploads durably save audio then its individual public metadata', async () => {
  const { env, calls, objects, outcomes, reservations, uploadBytes } = fixture();
  const response = await tracks({ request: await uploadRequest(env, { title: '夜航', description: 'Created with ElevenLabs' }), env });
  assert.equal(response.status, 201);
  const { track } = await response.json();
  assert.equal(track.title, '夜航');
  assert.equal(track.description, 'Created with ElevenLabs');
  assert.equal(track.language, 'en');
  assert.equal(track.aiGenerated, true);
  assert.equal(track.generationProvider, 'ElevenLabs');
  const stored = JSON.parse(new TextDecoder().decode(objects.get(metadataKey(track.id)).bytes));
  assert.equal(stored.aiGenerated, true);
  assert.equal(stored.generationProvider, 'ElevenLabs');
  assert.match(track.url, /^\/api\/music\/audio\?id=/);
  assert.equal(Object.hasOwn(track, 'objectKey'), false);
  assert.deepEqual(calls.map(call => call.operation), ['put', 'put']);
  assert.equal(calls[0].key, audioKey(track.id, 'mp3'));
  assert.equal(calls[1].key, metadataKey(track.id));
  assert.deepEqual(calls[0].options.onlyIf, { etagDoesNotMatch: '*' });
  assert.deepEqual(calls[1].options.onlyIf, { etagDoesNotMatch: '*' });
  assert.equal(reservations(), 2);
  assert.equal(outcomes.sqlite.prepare("SELECT COUNT(*) AS n FROM r2_put_outcomes WHERE outcome = 'stored'").get().n, 2);
  assert.equal(uploadBytes(), [...objects.values()].reduce((sum, object) => sum + object.bytes.length, 0));
  const listed = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
  assert.deepEqual((await listed.json()).tracks, [track]);
});

test('simultaneous uploads create separate tracks and retain both songs', async () => {
  const { env, objects } = fixture();
  const responses = await Promise.all(['One', 'Two'].map(async title => tracks({ request: await uploadRequest(env, { title }), env })));
  assert.ok(responses.every(response => response.status === 201));
  assert.equal([...objects.keys()].filter(key => key.startsWith('music/tracks/')).length, 2);
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.deepEqual(catalog.tracks.map(track => track.title).sort(), ['One', 'Two']);
});

test('a failed publication leaves audio unlisted and cannot play it by guessing its id', async () => {
  const { env, objects } = fixture({ failPublication: true });
  const response = await tracks({ request: await uploadRequest(env), env });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /Provider secrets/);
  assert.equal(objects.size, 1);
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.deepEqual(catalog.tracks, []);
  const trackId = [...objects.keys()][0].split('/').pop().slice(0, -4);
  assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${trackId}`), env })).status, 404);
});

test('missing or exhausted protection blocks each read/write before R2 access', async () => {
  for (const config of [{ costMissing: true }, { reservationLimit: 0 }]) {
    const { env, calls, install } = fixture(config);
    install();
    const expected = config.costMissing ? 503 : 429;
    for (const [handler, request] of [
      [tracks, new Request('https://www.mapkai.com/api/music/tracks')],
      [audio, new Request(`https://www.mapkai.com/api/music/audio?id=${id}`)],
      [tracks, await uploadRequest(env)],
    ]) assert.equal((await handler({ request, env })).status, expected);
    assert.deepEqual(calls, []);
  }
  const { env, calls, install } = fixture({ reservationLimit: 1 });
  install();
  const response = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env });
  assert.equal(response.status, 429);
  assert.deepEqual(calls.map(call => call.operation), ['get']);
});

test('audio supports streaming, seeking, HEAD, validators and rejects multiple or invalid ranges', async () => {
  const { env, calls, install, reservations } = fixture();
  const track = install();
  const response = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { headers: { Range: 'bytes=4-7' } }), env });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), `bytes 4-7/${mp3Bytes.length}`);
  assert.equal(response.headers.get('Content-Type'), 'audio/mpeg');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), mp3Bytes.slice(4, 8));
  assert.deepEqual(calls.map(call => call.operation), ['get', 'head', 'get']);
  assert.deepEqual(calls[2].options, { onlyIf: { etagMatches: track.audioEtag }, range: { offset: 4, length: 4 } });
  assert.equal(reservations(), 3);
  calls.length = 0;
  const head = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { method: 'HEAD' }), env });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.deepEqual(calls.map(call => call.operation), ['get', 'head']);
  for (const range of ['bytes=0-1,4-5', 'bytes=9999-', 'bytes=-0', 'bytes=a-b']) {
    calls.length = 0;
    const invalid = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { headers: { Range: range } }), env });
    assert.equal(invalid.status, 416);
    assert.deepEqual(calls.map(call => call.operation), ['get', 'head']);
  }
  const cached = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { headers: { 'If-None-Match': `"${track.audioEtag}"` } }), env });
  assert.equal(cached.status, 304);
});

test('public responses never expose private bucket keys and arbitrary keys cannot be requested', async () => {
  const { env, calls, install } = fixture();
  install();
  const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
  assert.doesNotMatch(await response.text(), /music\/audio\/|objectKey|audioEtag|schemaVersion|visibility/);
  calls.length = 0;
  for (const value of ['../../catalog/review-v1', 'raw/private-video.mp4', '']) {
    assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${encodeURIComponent(value)}`), env })).status, 404);
  }
  assert.deepEqual(calls, []);
});

test('uploads reject wrong signatures, mismatched MIME and oversized requests before writes', async () => {
  const { env, calls } = fixture();
  for (const file of [new File(['<html>not audio</html>'], 'bad.mp3', { type: 'audio/mpeg' }),
    new File([mp3Bytes], 'bad.mp3', { type: 'text/html' }), new File([mp3Bytes], 'bad.exe', { type: 'audio/mpeg' })]) {
    const response = await tracks({ request: await uploadRequest(env, { file }), env });
    assert.equal(response.status, 415);
  }
  const request = await uploadRequest(env);
  request.headers.set('Content-Length', String(MAX_MUSIC_UPLOAD_BYTES + 1));
  assert.equal((await tracks({ request, env })).status, 413);
  assert.deepEqual(calls, []);
});

test('a Dutch upload preserves its declaration and plays publicly beside existing English songs', async () => {
  const { env, objects, install } = fixture();
  const english = install(id, 'English song');
  const englishBefore = objects.get(metadataKey(id)).bytes.slice();
  const response = await tracks({ request: await uploadRequest(env, { title: 'Nederlandse Velden', language: 'nl' }), env });
  assert.equal(response.status, 201);
  const { track } = await response.json();
  assert.equal(track.language, 'nl');
  assert.equal(track.title, 'Nederlandse Velden');
  const stored = JSON.parse(new TextDecoder().decode(objects.get(metadataKey(track.id)).bytes));
  assert.equal(stored.language, 'nl');
  assert.deepEqual(objects.get(metadataKey(id)).bytes, englishBefore);
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.deepEqual(catalog.tracks.find(item => item.id === id), {
    id, title: english.title, description: english.description, language: 'en', lyrics: '', lyricsTiming: [], tempoBpm: null, tempoEstimate: null,
    aiGenerated: null, generationProvider: null,
    url: `/api/music/audio?id=${id}`, durationSeconds: null, createdAt: english.createdAt, filename: english.filename,
  });
  assert.deepEqual(catalog.tracks.find(item => item.id === track.id), track);
  const playback = await audio({ request: new Request(`https://www.mapkai.com${track.url}`), env });
  assert.equal(playback.status, 200);
  assert.deepEqual(new Uint8Array(await playback.arrayBuffer()), mp3Bytes);
});

test('a Chinese ElevenLabs upload publishes its title, language and AI disclosure with playable audio', async () => {
  const { env, objects } = fixture();
  const response = await tracks({ request: await uploadRequest(env, { title: '再看一眼', language: 'zh' }), env });
  assert.equal(response.status, 201);
  const { track } = await response.json();
  assert.equal(track.title, '再看一眼');
  assert.equal(track.language, 'zh');
  assert.equal(track.aiGenerated, true);
  assert.equal(track.generationProvider, 'ElevenLabs');
  const stored = JSON.parse(new TextDecoder().decode(objects.get(metadataKey(track.id)).bytes));
  assert.equal(stored.language, 'zh');
  assert.equal(stored.aiGenerated, true);
  assert.equal(stored.generationProvider, 'ElevenLabs');
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.deepEqual(catalog.tracks, [track]);
  const playback = await audio({ request: new Request(`https://www.mapkai.com${track.url}`), env });
  assert.equal(playback.status, 200);
  assert.deepEqual(new Uint8Array(await playback.arrayBuffer()), mp3Bytes);
});

test('English and Chinese multi-section lyrics normalize, persist and appear in the public list', async () => {
  for (const [language, suppliedLyrics, expectedLyrics] of [
    ['en', '  [Verse 1]\r\nLook again\r\nFind a new way\r\n\r\n[Chorus]\rMapKAI, look again\r\n  ',
      '[Verse 1]\nLook again\nFind a new way\n\n[Chorus]\nMapKAI, look again'],
    ['zh', '\n[主歌]\r\n再看一眼\r\n让好奇心指路\r\n\r\n[副歌]\r世界就在眼前\n',
      '[主歌]\n再看一眼\n让好奇心指路\n\n[副歌]\n世界就在眼前'],
  ]) {
    const { env, objects, calls } = fixture();
    const response = await tracks({ request: await uploadRequest(env, { language, lyrics: suppliedLyrics }), env });
    assert.equal(response.status, 201);
    const { track } = await response.json();
    assert.equal(track.lyrics, expectedLyrics);
    const stored = JSON.parse(new TextDecoder().decode(objects.get(metadataKey(track.id)).bytes));
    assert.equal(stored.lyrics, expectedLyrics);
    assert.equal(stored.schemaVersion, TRACK_SCHEMA);
    assert.deepEqual(calls.map(call => call.operation), ['put', 'put']);
    const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
    assert.deepEqual(catalog.tracks, [track]);
    const playback = await audio({ request: new Request(`https://www.mapkai.com${track.url}`), env });
    assert.equal(playback.status, 200);
    assert.deepEqual(new Uint8Array(await playback.arrayBuffer()), mp3Bytes);
  }
});

test('legacy songs without lyrics remain playable and expose an empty string without rewriting metadata', async () => {
  const { env, install, objects } = fixture();
  const legacy = install();
  const before = objects.get(metadataKey(id)).bytes.slice();
  assert.equal(Object.hasOwn(legacy, 'lyrics'), false);
  assert.equal(safeTrack(legacy), true);
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.equal(catalog.tracks[0].lyrics, '');
  assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env })).status, 200);
  assert.deepEqual(objects.get(metadataKey(id)).bytes, before);
  const response = await tracks({ request: await uploadRequest(env), env });
  const { track } = await response.json();
  assert.equal(response.status, 201);
  assert.equal(track.lyrics, '');
  assert.equal(JSON.parse(new TextDecoder().decode(objects.get(metadataKey(track.id)).bytes)).lyrics, '');
});

test('12,000-character Chinese lyrics exceed the old metadata cap and still list/play completely', async () => {
  const { env, objects } = fixture();
  const lyrics = '再看一眼'.repeat(MAX_LYRICS_CHARS / 4);
  const response = await tracks({ request: await uploadRequest(env, { language: 'zh', lyrics }), env });
  assert.equal(response.status, 201);
  const { track } = await response.json();
  assert.equal(track.lyrics, lyrics);
  const metadataBytes = objects.get(metadataKey(track.id)).bytes.length;
  assert.ok(metadataBytes > 16 * 1024 && metadataBytes <= MAX_TRACK_METADATA_BYTES);
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.equal(catalog.tracks[0].lyrics, lyrics);
  assert.equal((await audio({ request: new Request(`https://www.mapkai.com${track.url}`), env })).status, 200);
});

test('lyrics reject malformed values, control characters and oversized text without storage writes', async () => {
  for (const value of [{ lines: ['Look again'] }, ['Look again'], null, 123, true]) {
    assert.throws(() => normalizeLyrics(value), error => error.musicInputError && error.status === 400);
  }
  for (const lyrics of [new File(['Look again'], 'lyrics.txt', { type: 'text/plain' }),
    'Line one\u0000Line two', 'Line one\tLine two', 'Line one\u0085Line two', 'x'.repeat(MAX_LYRICS_CHARS + 1)]) {
    const { env, calls, reservations } = fixture();
    const response = await tracks({ request: await uploadRequest(env, { lyrics }), env });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Lyrics/);
    assert.deepEqual(calls, []);
    assert.equal(reservations(), 0);
  }
  const { env, calls } = fixture();
  const request = await uploadRequest(env, { lyrics: 'First value' });
  const form = await request.formData();
  form.append('lyrics', 'Second value');
  const duplicate = new Request(request.url, { method: 'POST', body: form,
    headers: { Origin: request.headers.get('Origin'), Cookie: request.headers.get('Cookie') } });
  assert.equal((await tracks({ request: duplicate, env })).status, 400);
  assert.deepEqual(calls, []);
});

test('malformed stored lyrics cannot reach the public catalog or audio response', async () => {
  for (const lyrics of [{ text: 'Look again' }, null, 'Wrong\u0000control', 'x'.repeat(MAX_LYRICS_CHARS + 1)]) {
    const { env, install, calls } = fixture();
    const stored = install(id, 'Invalid lyrics', { lyrics });
    assert.equal(safeTrack(stored), false);
    const catalog = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(catalog.status, 200);
    assert.deepEqual((await catalog.json()).tracks, []);
    assert.equal((await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${id}`), env })).status, 503);
    calls.length = 0;
    assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env })).status, 503);
    assert.deepEqual(calls.map(call => call.operation), ['get']);
  }
});

test('lyrics timing uses normalized original line indexes and complete multilingual sung-line coverage', () => {
  const lyrics = '  [Verse 1]\r\nLook again\r\nFind a new way\r\n\r\n [副歌] \r\n再看一眼\r\n  ';
  const cues = [{ line: 1, start: 1.25, end: 3 }, { line: 2, start: 3, end: 5.2 }, { line: 5, start: 8, end: 10 }];
  const normalized = normalizeLyricsTiming(lyrics, cues);
  assert.deepEqual(normalized, cues);
  assert.notEqual(normalized, cues);
  assert.notEqual(normalized[0], cues[0]);
  assert.deepEqual(normalizeLyricsTiming('[Instrumental]\n\n[Outro]', []), []);
  assert.deepEqual(normalizeLyricsTiming('Final line', [{ line: 0, start: 0, end: MAX_LYRICS_TIMING_SECONDS }]),
    [{ line: 0, start: 0, end: MAX_LYRICS_TIMING_SECONDS }]);
  const maximumLyrics = Array(MAX_LYRICS_TIMING_CUES).fill('Line').join('\n');
  const maximumCues = Array.from({ length: MAX_LYRICS_TIMING_CUES }, (_, line) => ({ line, start: line, end: line + 1 }));
  assert.equal(normalizeLyricsTiming(maximumLyrics, maximumCues).length, MAX_LYRICS_TIMING_CUES);
});

test('lyrics timing rejects malformed, incomplete, unordered, overlapping and out-of-bound cues', () => {
  const lyrics = '[Verse]\nFirst line\n\n[Chorus]\nSecond line';
  const valid = [{ line: 1, start: 1, end: 2 }, { line: 4, start: 3, end: 4 }];
  const invalid = [undefined, null, {}, 'timing', [], valid.slice(0, 1), new Array(2),
    [null, valid[1]], [[1, 1, 2], valid[1]], [{ ...valid[0], text: 'First line' }, valid[1]],
    [{ start: 1, end: 2 }, valid[1]], [{ ...valid[0], line: '1' }, valid[1]],
    [{ ...valid[0], line: 0 }, valid[1]], [{ ...valid[0], line: 2 }, valid[1]],
    [valid[1], valid[0]], [valid[0], { ...valid[1], line: 1 }],
    [{ ...valid[0], start: '1' }, valid[1]], [{ ...valid[0], start: -1 }, valid[1]],
    [{ ...valid[0], start: NaN }, valid[1]], [{ ...valid[0], end: Infinity }, valid[1]],
    [{ ...valid[0], end: 1 }, valid[1]], [valid[0], { ...valid[1], start: 1.9 }],
    [valid[0], { ...valid[1], end: MAX_LYRICS_TIMING_SECONDS + 0.01 }],
  ];
  for (const value of invalid) assert.throws(() => normalizeLyricsTiming(lyrics, value),
    error => error.musicInputError && error.status === 400);
  const excessLyrics = Array(MAX_LYRICS_TIMING_CUES + 1).fill('Line').join('\n');
  const excessCues = Array.from({ length: MAX_LYRICS_TIMING_CUES + 1 }, (_, line) => ({ line, start: line, end: line + 1 }));
  assert.throws(() => normalizeLyricsTiming(excessLyrics, excessCues), /600 cues/);
});

test('stored lyric timing is public only after exact normalized UTF-8 hash verification', async () => {
  const { env, install, objects } = fixture();
  const suppliedLyrics = ' [Verse]\r\nLook again\r\n\r\n[副歌]\r\n再看一眼\r\n ';
  const lyrics = normalizeLyrics(suppliedLyrics);
  const lyricsTiming = [{ line: 1, start: 2.5, end: 5 }, { line: 4, start: 6, end: 9.25 }];
  const lyricsTimingSha256 = createHash('sha256').update(lyrics, 'utf8').digest('hex');
  const stored = install(id, 'Timed lyrics', { lyrics: suppliedLyrics, lyricsTiming, lyricsTimingSha256 });
  const before = objects.get(metadataKey(id)).bytes.slice();
  assert.equal(safeTrack(stored), true);
  assert.deepEqual(publicTrack(stored).lyricsTiming, []);
  const readable = await readTrack(env.MAPKAI_REVIEW_MEDIA, id);
  assert.notEqual(readable, stored);
  assert.deepEqual(publicTrack(readable).lyricsTiming, lyricsTiming);
  assert.deepEqual(publicTrack({ ...readable }).lyricsTiming, []);
  const publicCues = publicTrack(readable).lyricsTiming;
  publicCues[0].start = 100;
  assert.deepEqual(publicTrack(readable).lyricsTiming, lyricsTiming);
  readable.lyrics = lyrics.replace('Look again', 'Different words');
  assert.deepEqual(publicTrack(readable).lyricsTiming, []);
  const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
  assert.equal(response.status, 200);
  const catalog = await response.json();
  assert.equal(catalog.tracks[0].lyrics, lyrics);
  assert.deepEqual(catalog.tracks[0].lyricsTiming, lyricsTiming);
  assert.equal(Object.hasOwn(catalog.tracks[0], 'lyricsTimingSha256'), false);
  assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env })).status, 200);
  assert.deepEqual(objects.get(metadataKey(id)).bytes, before);
});

test('missing, invalid or stale lyric timing falls back without blocking catalog, playback or seeking', async () => {
  const lyrics = '[Verse]\nFirst line\n\n[Chorus]\nSecond line';
  const lyricsTiming = [{ line: 1, start: 1, end: 2 }, { line: 4, start: 3, end: 4 }];
  const lyricsTimingSha256 = createHash('sha256').update(lyrics, 'utf8').digest('hex');
  for (const metadata of [
    {}, { lyricsTiming }, { lyricsTiming, lyricsTimingSha256: 'a'.repeat(64) },
    { lyricsTiming, lyricsTimingSha256: { toString: null } },
    { lyricsTiming, lyricsTimingSha256: [lyricsTimingSha256] },
    { lyricsTiming: null, lyricsTimingSha256 }, { lyricsTiming: {}, lyricsTimingSha256 },
    { lyricsTiming: [], lyricsTimingSha256 }, { lyricsTiming: lyricsTiming.slice(0, 1), lyricsTimingSha256 },
    { lyricsTiming: [lyricsTiming[0], { ...lyricsTiming[1], start: 1.5 }], lyricsTimingSha256 },
    { lyricsTiming, lyricsTimingSha256, lyrics: lyrics.replace('First line', 'Changed line') },
  ]) {
    const { env, install, objects } = fixture();
    const stored = install(id, 'Plain lyric fallback', { lyrics, ...metadata });
    const before = objects.get(metadataKey(id)).bytes.slice();
    assert.equal(safeTrack(stored), true);
    assert.deepEqual(publicTrack(stored).lyricsTiming, []);
    const readable = await readTrack(env.MAPKAI_REVIEW_MEDIA, id);
    assert.deepEqual(readable.lyricsTiming, []);
    assert.equal(Object.hasOwn(readable, 'lyricsTimingSha256'), false);
    const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).tracks[0].lyricsTiming, []);
    const playback = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env });
    assert.equal(playback.status, 200);
    assert.deepEqual(new Uint8Array(await playback.arrayBuffer()), mp3Bytes);
    const range = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { headers: { Range: 'bytes=417-420' } }), env });
    assert.equal(range.status, 206);
    assert.deepEqual(new Uint8Array(await range.arrayBuffer()), mp3Bytes.slice(417, 421));
    assert.deepEqual(objects.get(metadataKey(id)).bytes, before);
  }
});

test('private verified tempo keeps measured BPM and recording identity without exposing its declaration', async () => {
  const audioEtag = createHash('md5').update(mp3Bytes).digest('hex');
  for (const bpm of [180, 90, 179.8, 20, 300]) {
    const { env, install, objects, calls } = fixture();
    const stored = install(id, 'Measured tempo', { tempo: { bpm, status: 'verified', audioEtag } });
    const original = structuredClone(stored);
    const before = objects.get(metadataKey(id)).bytes.slice();
    assert.equal(safeTrack(stored), true);
    assert.equal(publicTrack(stored).tempoBpm, bpm);
    const readable = await readTrack(env.MAPKAI_REVIEW_MEDIA, id);
    assert.equal(publicTrack(readable).tempoBpm, bpm);
    const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(response.status, 200);
    const published = (await response.json()).tracks[0];
    assert.equal(published.tempoBpm, bpm);
    assert.equal(Object.hasOwn(published, 'tempo'), false);
    assert.equal(Object.hasOwn(published, 'audioEtag'), false);
    const playback = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env });
    assert.equal(playback.status, 200);
    assert.deepEqual(new Uint8Array(await playback.arrayBuffer()), mp3Bytes);
    assert.deepEqual(stored, original);
    assert.deepEqual(objects.get(metadataKey(id)).bytes, before);
    assert.equal(calls.some(call => call.operation === 'put'), false);
  }
});

test('missing, invalid or unverified tempo hides its label without blocking catalog or original playback', async () => {
  const audioEtag = createHash('md5').update(mp3Bytes).digest('hex');
  const valid = { bpm: 180, status: 'verified', audioEtag };
  const invalidTempo = [null, [], '180', 180, {}, { bpm: 180 },
    { ...valid, bpm: '180' }, { ...valid, bpm: null }, { ...valid, bpm: NaN }, { ...valid, bpm: Infinity },
    { ...valid, bpm: 19.99 }, { ...valid, bpm: 300.01 },
    { ...valid, status: 'unverified' }, { ...valid, status: 'requested' }, { ...valid, status: true },
    { ...valid, audioEtag: '0'.repeat(32) }, { ...valid, audioEtag: null },
    { bpm: 180, status: 'verified' },
  ];
  const cases = [{}, { requestedTempoBpm: 180, tempoBpm: 180, runningFitStatus: 'verified' },
    ...invalidTempo.map(tempo => ({ tempo }))];
  for (const metadata of cases) {
    const { env, install, objects, calls } = fixture();
    const stored = install(id, 'Optional tempo fallback', metadata);
    const original = structuredClone(stored);
    const before = objects.get(metadataKey(id)).bytes.slice();
    assert.equal(safeTrack(stored), true);
    assert.equal(publicTrack(stored).tempoBpm, null);
    const readable = await readTrack(env.MAPKAI_REVIEW_MEDIA, id);
    assert.equal(publicTrack(readable).tempoBpm, null);
    const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).tracks[0].tempoBpm, null);
    const playback = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env });
    assert.equal(playback.status, 200);
    assert.deepEqual(new Uint8Array(await playback.arrayBuffer()), mp3Bytes);
    const head = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { method: 'HEAD' }), env });
    assert.equal(head.status, 200);
    assert.deepEqual(stored, original);
    assert.deepEqual(objects.get(metadataKey(id)).bytes, before);
    assert.equal(calls.some(call => call.operation === 'put'), false);
  }
});

const auditedRecordings = [
  // Exact recording identities and raw observed candidates, including the
  // single-candidate 025/051 and the conflicting sections in 041.
  { id: '5acde69b-c30b-4b39-8b76-b544737135f5', audioEtag: 'a3f5810939c4475d00072cb863fea676', fileSize: 2897721,
    bpmCandidates: [95.9784, 191.9572], confidence: 'strong', near180: false, sectionAmbiguity: false },
  { id: 'd2b9dd41-919b-4392-8488-5fabee707c40', audioEtag: 'be7e4ef3fc9c30fccb05f1d7ceac553a', fileSize: 2897721,
    bpmCandidates: [90.0556, 180.0629], confidence: 'strong', near180: true, sectionAmbiguity: false },
  { id: 'cbbdef58-3ec6-40f7-be79-0d7fc96f4c70', audioEtag: '37587d40e3c23cc3728d3761f8094fae', fileSize: 3377956,
    bpmCandidates: [167.9501], confidence: 'moderate', near180: false, sectionAmbiguity: false },
  { id: 'f371a248-b6c3-4ad9-89c5-467aa2886313', audioEtag: 'f4ec0145fda80131c2bd9f1d0cdc585d', fileSize: 2897721,
    bpmCandidates: [85.9968, 172.0244], confidence: 'review', near180: false, sectionAmbiguity: true },
  { id: '8119cee8-55f1-4374-b1a4-25f3c7522935', audioEtag: '89745f56d1519ac45b6722b3a96960f9', fileSize: 2897720,
    bpmCandidates: [90.0076, 180.004], confidence: 'moderate', near180: true, sectionAmbiguity: false },
  { id: '3ff31ae1-2e8d-4fc2-83c3-d8d5dd4f9e88', audioEtag: '688258e2d508a03d91ab029c8b71848e', fileSize: 2897720,
    bpmCandidates: [89.9952, 179.983], confidence: 'strong', near180: true, sectionAmbiguity: false },
  { id: '451bf81c-35ae-4fc1-b53d-8a6f8bb92725', audioEtag: '444cd129d6cc9d8e6a14809deafc1e49', fileSize: 2897720,
    bpmCandidates: [179.9767], confidence: 'moderate', near180: true, sectionAmbiguity: false },
  { id: '071f823e-75d8-4414-93d8-d6036cddb44f', audioEtag: '730193809381326d2132b27979c6efde', fileSize: 2897720,
    bpmCandidates: [95.0041, 190.0549], confidence: 'moderate', near180: false, sectionAmbiguity: false },
  { id: '4f8a674a-4647-470c-b591-fdf11d6e0886', audioEtag: 'adc870133b54a9047d4cbd45801420b9', fileSize: 2897720,
    bpmCandidates: [90.0045, 179.9902], confidence: 'moderate', near180: true, sectionAmbiguity: false },
  { id: '5107ad5f-8340-43b4-9feb-774beaaa0e2f', audioEtag: '1b5b557d72e371af58562b55ddb27e0d', fileSize: 2897720,
    bpmCandidates: [90.0312, 180.0114], confidence: 'moderate', near180: true, sectionAmbiguity: false },
];

test('audited tempo estimates retain observed precision, ambiguity and the conservative near-180 selection', () => {
  for (const recording of auditedRecordings) {
    const estimate = auditedTempoEstimate(recording);
    assert.deepEqual(estimate, { bpmCandidates: recording.bpmCandidates, confidence: recording.confidence,
      metricalAmbiguity: true, sectionAmbiguity: recording.sectionAmbiguity,
      near180: recording.near180, analyzedAt: '2026-10-18' });
    // Projection is a fresh safe value; a caller cannot mutate the frozen map.
    estimate.bpmCandidates[0] = 180;
    assert.deepEqual(auditedTempoEstimate(recording).bpmCandidates, recording.bpmCandidates);
    assert.equal(auditedTempoEstimate({ ...recording, id }), null);
    assert.equal(auditedTempoEstimate({ ...recording, audioEtag: '0'.repeat(32) }), null);
    assert.equal(auditedTempoEstimate({ ...recording, audioEtag: recording.audioEtag.toUpperCase() }), null);
    assert.equal(auditedTempoEstimate({ ...recording, fileSize: recording.fileSize + 1 }), null);
    assert.equal(auditedTempoEstimate({ ...recording, fileSize: String(recording.fileSize) }), null);
    assert.equal(auditedTempoEstimate({ id: recording.id }), null);
  }
  assert.equal(auditedTempoEstimate(null), null);
  assert.equal(auditedTempoEstimate({}), null);
  assert.equal(auditedRecordings.filter(recording => recording.near180).length, 6);
});

test('catalog projects checked-in estimates without trusting stored fields or changing original metadata', async () => {
  const { env, install, objects, calls } = fixture();
  const before = new Map();
  for (const recording of auditedRecordings) {
    const { id: trackId, audioEtag, fileSize } = recording;
    const stored = install(trackId, 'Audited recording', { audioEtag, fileSize,
      tempoEstimate: { bpmCandidates: [180], confidence: 'strong', near180: true } });
    const projection = publicTrack(stored);
    assert.equal(projection.tempoBpm, null);
    assert.deepEqual(projection.tempoEstimate, auditedTempoEstimate(recording));
    assert.equal(Object.hasOwn(projection, 'audioEtag'), false);
    assert.equal(Object.hasOwn(projection, 'fileSize'), false);
    assert.equal(Object.hasOwn(projection, 'objectKey'), false);
    before.set(metadataKey(trackId), objects.get(metadataKey(trackId)).bytes.slice());
  }
  const spoofed = install(id, 'Unknown recording', { tempoEstimate: {
    bpmCandidates: [180], confidence: 'strong', metricalAmbiguity: false,
    sectionAmbiguity: false, near180: true, analyzedAt: '2026-10-18',
  } });
  assert.equal(publicTrack(spoofed).tempoEstimate, null);
  before.set(metadataKey(id), objects.get(metadataKey(id)).bytes.slice());
  const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
  assert.equal(response.status, 200);
  const published = (await response.json()).tracks;
  for (const recording of auditedRecordings) {
    const track = published.find(track => track.id === recording.id);
    assert.deepEqual(track.tempoEstimate, auditedTempoEstimate(recording));
    assert.equal(track.tempoBpm, null);
  }
  assert.equal(published.find(track => track.id === id).tempoEstimate, null);
  for (const [key, bytes] of before) assert.deepEqual(objects.get(key).bytes, bytes);
  assert.equal(calls.some(call => call.operation === 'put'), false);
});

test('single-track discovery reads one guarded metadata object and returns the same public estimate', async () => {
  const { env, install, objects, calls, reservations } = fixture();
  const recording = auditedRecordings[1];
  const stored = install(recording.id, 'One audited recording', {
    audioEtag: recording.audioEtag, fileSize: recording.fileSize,
  });
  const before = objects.get(metadataKey(recording.id)).bytes.slice();
  const response = await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${recording.id}`), env });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { track: publicTrack(stored) });
  assert.equal(reservations(), 1);
  assert.deepEqual(calls.map(call => [call.operation, call.key]), [['get', metadataKey(recording.id)]]);
  assert.deepEqual(objects.get(metadataKey(recording.id)).bytes, before);
});

test('invalid single-track links reject before R2 and missing or archived songs are not exposed', async () => {
  for (const query of ['', 'not-a-uuid', `${id}&id=${id}`, `${id}&cursor=`, `${id}&cursor=50`]) {
    const { env, calls, reservations } = fixture();
    const response = await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${query}`), env });
    assert.equal(response.status, 400);
    assert.deepEqual(calls, []);
    assert.equal(reservations(), 0);
  }
  for (const state of ['missing', 'archived', 'unsupported-language']) {
    const { env, install, calls, reservations } = fixture();
    if (state === 'archived') install(id, 'Archived song', { visibility: 'ARCHIVED' });
    if (state === 'unsupported-language') install(id, 'Hidden language', { language: 'fr' });
    const response = await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${id}`), env });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Song not found.' });
    assert.equal(reservations(), 1);
    assert.deepEqual(calls.map(call => [call.operation, call.key]), [['get', metadataKey(id)]]);
  }
  const { env, install, calls } = fixture({ costMissing: true });
  install();
  const response = await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${id}`), env });
  assert.equal(response.status, 503);
  assert.deepEqual(calls, []);
});

test('ordinary uploads cannot declare a verified tempo or override either public tempo projection', async () => {
  for (const [name, value] of [
    ['tempo', JSON.stringify({ bpm: 180, status: 'verified', audioEtag: '0'.repeat(32) })],
    ['tempoBpm', '180'], ['requestedTempoBpm', '180'],
    ['tempoEstimate', JSON.stringify({ bpmCandidates: [180], near180: true })],
    ['bpmCandidates', '[180]'], ['near180', 'true'],
  ]) {
    const { env, calls, reservations } = fixture();
    const request = await uploadRequest(env);
    const form = await request.formData();
    form.set(name, value);
    const tampered = new Request(request.url, { method: 'POST', body: form,
      headers: { Origin: request.headers.get('Origin'), Cookie: request.headers.get('Cookie') } });
    assert.equal((await tracks({ request: tampered, env })).status, 400);
    assert.deepEqual(calls, []);
    assert.equal(reservations(), 0);
  }
});

test('legacy provenance remains unknown while verified generation fields are public', async () => {
  const { env, install } = fixture();
  install(id, 'Unknown legacy song');
  const generatedId = '22222222-2222-4222-8222-222222222222';
  install(generatedId, 'Verified import', { language: 'nl', aiGenerated: true, generationProvider: 'ElevenLabs' });
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  const legacy = catalog.tracks.find(track => track.id === id);
  assert.equal(legacy.aiGenerated, null);
  assert.equal(legacy.generationProvider, null);
  const generated = catalog.tracks.find(track => track.id === generatedId);
  assert.equal(generated.aiGenerated, true);
  assert.equal(generated.generationProvider, 'ElevenLabs');
  for (const trackId of [id, generatedId]) {
    assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${trackId}`), env })).status, 200);
  }
});

test('partial or invalid stored AI provenance cannot publish or serve audio', async () => {
  for (const metadata of [
    { aiGenerated: true }, { generationProvider: 'ElevenLabs' },
    { aiGenerated: 'true', generationProvider: 'ElevenLabs' },
    { aiGenerated: false, generationProvider: 'ElevenLabs' },
    { aiGenerated: true, generationProvider: 'Unknown provider' },
  ]) {
    const { env, install, calls } = fixture();
    install(id, 'Unverified disclosure', metadata);
    const catalog = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(catalog.status, 200);
    assert.deepEqual((await catalog.json()).tracks, []);
    assert.equal((await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${id}`), env })).status, 503);
    calls.length = 0;
    const response = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`), env });
    assert.equal(response.status, 503);
    assert.deepEqual(calls.map(call => call.operation), ['get']);
  }
});

test('upload clients cannot override server-owned generation disclosure', async () => {
  const { env, calls, reservations } = fixture();
  const request = await uploadRequest(env);
  const form = await request.formData();
  form.set('aiGenerated', 'false');
  form.set('generationProvider', 'Unknown provider');
  const tampered = new Request(request.url, { method: 'POST', body: form,
    headers: { Origin: request.headers.get('Origin'), Cookie: request.headers.get('Cookie') } });
  assert.equal((await tracks({ request: tampered, env })).status, 400);
  assert.deepEqual(calls, []);
  assert.equal(reservations(), 0);
});

test('uploads require a supported owner-declared language and public list/playback hide other languages', async () => {
  const { env, calls, objects, install } = fixture();
  for (const language of ['fr', 'de', 'EN', 'NL', 'ZH', 'zh-CN', '', null]) {
    const response = await tracks({ request: await uploadRequest(env, { language }), env });
    assert.equal(response.status, 400);
  }
  assert.deepEqual(calls, []);
  install(id, 'English song');
  const hiddenIds = [
    ['22222222-2222-4222-8222-222222222222', 'fr'],
    ['33333333-3333-4333-8333-333333333333', undefined],
  ];
  for (const [otherId, language] of hiddenIds) {
    const other = install(otherId, 'Other language');
    const bytes = encoder.encode(JSON.stringify({ ...other, language }));
    objects.set(metadataKey(otherId), { key: metadataKey(otherId), bytes, etag: createHash('md5').update(bytes).digest('hex') });
  }
  const catalog = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.deepEqual(catalog.tracks.map(track => [track.title, track.language]), [['English song', 'en']]);
  for (const [otherId] of hiddenIds) {
    assert.equal((await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${otherId}`), env })).status, 404);
  }
});

const concat = (...values) => {
  const output = new Uint8Array(values.reduce((sum, value) => sum + value.length, 0));
  let offset = 0;
  for (const value of values) { output.set(value, offset); offset += value.length; }
  return output;
};
const box = (type, payload) => {
  const header = new Uint8Array(8);
  new DataView(header.buffer).setUint32(0, payload.length + 8);
  header.set(encoder.encode(type), 4);
  return concat(header, payload);
};

test('MP3 ID3, PCM WAV and complete audio-only M4A containers validate while header shells reject', async () => {
  const tagged = new File([new Uint8Array([73, 68, 51, 4, 0, 0, 0, 0, 0, 0]), mp3Bytes], 'tagged.mp3', { type: 'audio/mpeg' });
  assert.equal((await validateAudio(tagged)).extension, 'mp3');
  const wav = new Uint8Array(46);
  const view = new DataView(wav.buffer);
  wav.set(encoder.encode('RIFF'), 0); view.setUint32(4, 38, true); wav.set(encoder.encode('WAVEfmt '), 8);
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  wav.set(encoder.encode('data'), 36); view.setUint32(40, 2, true);
  assert.equal((await validateAudio(new File([wav], 'sound.wav', { type: 'audio/wav' }))).extension, 'wav');
  const ftyp = box('ftyp', concat(encoder.encode('M4A '), new Uint8Array(4), encoder.encode('isom')));
  const uints = values => {
    const data = new Uint8Array(values.length * 4);
    values.forEach((value, index) => new DataView(data.buffer).setUint32(index * 4, value));
    return data;
  };
  const sampleEntry = new Uint8Array(28);
  const sampleView = new DataView(sampleEntry.buffer);
  sampleView.setUint16(6, 1); sampleView.setUint16(16, 2); sampleView.setUint16(18, 16); sampleView.setUint32(24, 44100 * 65536);
  const track = (handler, dataOffset = 0) => box('trak', box('mdia', concat(
    box('hdlr', concat(new Uint8Array(8), encoder.encode(handler), new Uint8Array(12))),
    box('minf', box('stbl', concat(
      box('stsd', concat(uints([0, 1]), box('mp4a', sampleEntry))),
      box('stsz', uints([0, 4, 1])), box('stts', uints([0, 1, 1, 1024])),
      box('stsc', uints([0, 1, 1, 1, 1])), box('stco', uints([0, 1, dataOffset])),
    ))),
  )));
  const moovSize = box('moov', track('soun')).length;
  const moov = box('moov', track('soun', ftyp.length + moovSize + 8));
  const m4a = new File([ftyp, moov, box('mdat', new Uint8Array(4))], 'sound.m4a', { type: 'audio/mp4' });
  assert.equal((await validateAudio(m4a)).extension, 'm4a');
  const video = new File([ftyp, box('moov', concat(track('soun'), track('vide')))], 'video.m4a', { type: 'audio/mp4' });
  await assert.rejects(validateAudio(video), error => error.status === 415);
  for (const file of [new File([new Uint8Array([0xff, 0xfb, 0x90, 0])], 'header.mp3', { type: 'audio/mpeg' }),
    new File([ftyp, moov], 'header.m4a', { type: 'audio/mp4' }),
    new File([ftyp, moov, box('mdat', new Uint8Array(3))], 'truncated.m4a', { type: 'audio/mp4' })]) {
    await assert.rejects(validateAudio(file), error => error.status === 415);
  }
});

test('pagination retains all songs without overwriting metadata objects', async () => {
  const { env, install } = fixture();
  for (let index = 0; index < 53; index++) install(`${String(index).padStart(8, '0')}-1111-4111-8111-111111111111`, `Song ${index}`);
  const page1 = await (await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env })).json();
  assert.equal(page1.tracks.length, 50);
  assert.ok(page1.nextCursor);
  const page2 = await (await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?cursor=${page1.nextCursor}`), env })).json();
  assert.equal(page2.tracks.length, 3);
  assert.equal(page2.nextCursor, null);
  assert.equal(new Set([...page1.tracks, ...page2.tracks].map(track => track.id)).size, 53);
});

test('archiving one song hides its catalog and direct playback while retaining every object and other lyrics', async () => {
  const { env, install, calls, objects } = fixture();
  const archivedId = '6e294673-6d7c-4c16-8464-f43c88a4d3e2';
  const otherIds = Array.from({ length: 7 }, (_, index) => `${String(index + 1).padStart(8, '0')}-1111-4111-8111-111111111111`);
  const lyricsTiming = [{ line: 1, start: 1, end: 2 }];
  const expected = [];
  for (const [index, trackId] of otherIds.entries()) {
    const lyrics = `[Verse]\nOriginal sung line ${index}`;
    const stored = install(trackId, `Remaining song ${index}`, { lyrics, lyricsTiming,
      lyricsTimingSha256: createHash('sha256').update(lyrics, 'utf8').digest('hex') });
    const readable = await readTrack(env.MAPKAI_REVIEW_MEDIA, trackId);
    expected.push(publicTrack(readable));
    assert.equal(safeTrack(stored), true);
  }
  const archived = install(archivedId, 'Dutch Horizons — Rock Version', { visibility: 'ARCHIVED', language: 'nl',
    lyrics: '[Verse]\nOriginal Dutch lyrics', lyricsTiming: [{ line: 1, start: 2, end: 3 }],
    lyricsTimingSha256: createHash('sha256').update('[Verse]\nOriginal Dutch lyrics', 'utf8').digest('hex') });
  const before = new Map([...objects].map(([key, object]) => [key, object.bytes.slice()]));
  assert.equal(safeTrack(archived), false);
  assert.equal(await readTrack(env.MAPKAI_REVIEW_MEDIA, archivedId), null);
  const catalog = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
  assert.equal(catalog.status, 200);
  const listed = await catalog.json();
  assert.equal(listed.tracks.length, 7);
  assert.deepEqual(listed.tracks.sort((a, b) => a.id.localeCompare(b.id)), expected.sort((a, b) => a.id.localeCompare(b.id)));
  assert.equal(listed.nextCursor, null);
  for (const method of ['GET', 'HEAD']) {
    calls.length = 0;
    const response = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${archivedId}`, {
      method, headers: { Range: 'bytes=0-3' } }), env });
    assert.equal(response.status, 404);
    assert.deepEqual(calls.map(({ operation, key }) => ({ operation, key })), [{ operation: 'get', key: metadataKey(archivedId) }]);
  }
  for (const trackId of otherIds) {
    const response = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${trackId}`), env });
    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), mp3Bytes);
  }
  assert.equal(objects.size, before.size);
  for (const [key, bytes] of before) assert.deepEqual(objects.get(key).bytes, bytes);
  assert.equal(calls.some(call => call.operation === 'put' || call.operation === 'delete'), false);
});

test('malformed archived records fail closed before accessing their audio objects', async () => {
  for (const invalid of [
    { schemaVersion: 'mapkai-music-track.v2' }, { id: '22222222-2222-4222-8222-222222222222' },
    { objectKey: 'music/audio/other.mp3' }, { fileSize: 0 }, { title: '' },
    { lyrics: { text: 'Malformed lyrics' } }, { language: 'fr' },
    { aiGenerated: true, generationProvider: 'Unknown provider' },
  ]) {
    const { env, install, calls } = fixture();
    install(id, 'Invalid archived song', { visibility: 'ARCHIVED', ...invalid });
    const catalog = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(catalog.status, 200);
    assert.deepEqual((await catalog.json()).tracks, []);
    assert.equal((await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks?id=${id}`), env })).status, 503);
    for (const method of ['GET', 'HEAD']) {
      calls.length = 0;
      const response = await audio({ request: new Request(`https://www.mapkai.com/api/music/audio?id=${id}`, { method }), env });
      assert.equal(response.status, 503);
      assert.deepEqual(calls.map(({ operation, key }) => ({ operation, key })), [{ operation: 'get', key: metadataKey(id) }]);
    }
  }
});

test('one corrupt record on page five is isolated and does not increase guarded reads', async t => {
  const { env, objects, calls, reservations, install } = fixture();
  const ids = Array.from({ length: 247 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`);
  for (const trackId of ids) install(trackId);
  objects.get(metadataKey(ids[200])).bytes = encoder.encode('{"title":"broken');
  const log = t.mock.method(console, 'warn', () => {});
  const results = [];
  let cursor = null;
  do {
    const response = await tracks({ request: new Request(`https://www.mapkai.com/api/music/tracks${cursor ? `?cursor=${cursor}` : ''}`), env });
    assert.equal(response.status, 200);
    const data = await response.json();
    results.push(...data.tracks.map(track => track.id));
    cursor = data.nextCursor;
  } while (cursor);
  assert.deepEqual(results, ids.filter((_, index) => index !== 200));
  assert.equal(log.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0].arguments.slice(1), [ids[200], 'Malformed JSON']);
  assert.equal(calls.filter(item => item.operation === 'list').length, 5);
  assert.equal(calls.filter(item => item.operation === 'get').length, 247);
  assert.equal(reservations(), 252);
});

test('catalog never converts a denied quota, provider outage or interrupted read into an empty page', async () => {
  for (const fault of ['quota', 'storage', 'stream']) {
    const { env, install } = fixture(fault === 'quota' ? { reservationLimit: 1 } : {});
    install();
    const failure = async () => { throw new Error('Internal service failure'); };
    if (fault === 'storage') env.MAPKAI_REVIEW_MEDIA.get = failure;
    if (fault === 'stream') env.MAPKAI_REVIEW_MEDIA.get = async () => ({ size: 12, json: failure });
    const response = await tracks({ request: new Request('https://www.mapkai.com/api/music/tracks'), env });
    assert.equal(response.status, fault === 'quota' ? 429 : 503);
    const data = await response.json();
    assert.equal(Object.hasOwn(data, 'tracks'), false);
    assert.doesNotMatch(data.error, /Internal service/);
  }
});
