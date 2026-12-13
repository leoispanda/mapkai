import assert from 'node:assert/strict';
import test from 'node:test';
import { compareStories, readStories } from './story-music.mjs';

function fixture() {
  const article = { id: 'a', titleZh: '旧标题', fieldCode: '01', categoryCode: '00', conceptName: 'A', conceptNameZh: '甲' };
  const files = {
    'content/field-fables.js': 'globalThis.MAPKAI_FIELD_CONCEPT_FABLES = ' +
      JSON.stringify([article, { ...article, id: 'b' }, { ...article, id: 'c' }]) + ';',
    'music/song-catalog.json': JSON.stringify({ songs: ['x', 'y', 'z'].map((id, number) => ({ id, number, songName: id })) }),
    'script.js': `const storyThemeSongIds = {
  "a": "x"
};
const storyRelatedSongs = [
  {"id":"y","storyIds":["a","b"]},
  {"id":"z","storyIds":["b"]},
];
const categorySongEditionFieldCodes = {
  "x": ["01"]
};
const categoryGroupSongEditions = {
  "00": [{"id":"x"}]
};
const storyMusicVideos = {
  "b": {
    id: "film",
  },
};`
  };
  return files;
}

test('keep each role, shared recordings, multiple related tracks, video and empty stories distinct', () => {
  const source = fixture();
  const before = readStories(file => source[file]);
  assert.equal(before.get('a').music.theme.id, 'x');
  assert.deepEqual(before.get('a').music.related.map(song => song.id), ['y']);
  assert.deepEqual(before.get('b').music.related.map(song => song.id), ['y', 'z']);
  assert.equal(before.get('b').music.video.id, 'film');
  assert.deepEqual(before.get('c').music, { theme: null, related: [], video: null });
  const after = structuredClone(before);
  after.get('a').article.titleZh = '新标题';
  compareStories(before, after);
});

test('missing release data, missing recordings and broken theme exposure cannot mean no music', () => {
  for (const [needle, replacement, expected] of [
    ['storyRelatedSongs', 'obsolete', /Missing music data/],
    ['"id":"y"', '"id":"unknown"', /unknown recording/],
    ['"x": ["01"]', '"x": []', /unavailable/]
  ]) {
    const files = fixture();
    files['script.js'] = files['script.js'].replace(needle, replacement);
    assert.throws(() => readStories(file => files[file]), expected);
  }
});

test('reject silent changes even when the candidate still has valid recordings', () => {
  const source = fixture();
  const original = readStories(file => source[file]);
  for (const mutate of [
    rows => rows.delete('a'),
    rows => rows.get('a').article.fieldCode = '02',
    rows => rows.get('a').article.conceptNameZh = '乙',
    rows => rows.get('a').music.theme = null,
    rows => rows.get('a').music.theme = rows.get('b').music.related[1],
    rows => rows.get('b').music.theme = rows.get('b').music.related.pop(),
    rows => rows.get('b').music.related.reverse(),
    rows => rows.get('b').music.related.shift(),
    rows => rows.get('c').music.related.push(rows.get('a').music.theme),
    rows => rows.get('b').music.video = null
  ]) {
    const candidate = structuredClone(original);
    mutate(candidate);
    assert.throws(() => compareStories(original, candidate), /changed|missing/);
  }
});
