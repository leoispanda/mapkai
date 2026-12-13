import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import { publicVideos } from '../functions/api/music/_videos.js';

const read = path => readFileSync(new URL('../public/toolbox/overview/' + path, import.meta.url), 'utf8');
const app = read('app.js').split('async function initialize()')[0].replace('export function videoIndex','function videoIndex');
function overview(lang) {
  const ctx = vm.createContext({document: {documentElement: {lang}}, directory: JSON.parse(read('catalog.json')), movies: publicVideos()});
  vm.runInContext(app + '\ncatalog = directory; songsById = new Map(catalog.songs.map(s=>[s.id,s])); films = movies; indexContent(); visibleFields = fields;', ctx);
  return ctx;
}
for (const language of ['zh','en']) {
  test(language + ' story filters form a partition and preserve every link back to its story', () => {
    const ctx = overview(language);
    const groups = new Map(ctx.libraryFilters());
    const all = groups.get('all'), theme = groups.get('theme'), related = groups.get('related'), none = groups.get('none');
    assert.equal(theme.length + related.length + none.length, all.length);
    assert.equal(new Set([...theme,...related,...none]).size, all.length);
    assert.equal(groups.get('paired').length, theme.length + related.length);
    for (const story of all) {
      const row = ctx.storyEntry(story);
      assert.ok(row.includes('/concept-fables/' + story.id + '?lang=' + language));
      for (const track of ctx.storySongs(story)) {
        assert.ok(row.includes('/share/song/' + track.id + '?lang=' + language));
        assert.ok(vm.runInContext('songStories',ctx).get(track.id).includes(story));
      }
      if (story.filmId) assert.ok(row.includes('/share/film/' + story.filmId + '?lang=' + language));
    }
    const blocked = {...theme[0],public:false};
    assert.equal(ctx.storyMedia(blocked), '');
    assert.doesNotMatch(ctx.storyEntry(blocked), /href=/);
  });
  test(language + ' bilingual search finds recordings, their stories and videos', () => {
    const ctx = overview(language);
    const field = ctx.directory.categories.flatMap(c=>c.fields).find(f=>f.stories.some(s=>s.filmId && s.relatedSongIds.length));
    const story = field.stories.find(s=>s.filmId && s.relatedSongIds.length);
    const track = ctx.storySongs(story)[0];
    for (const term of [story.title.en, story.title.zh, story.concept.zh, track.title, '#' + track.number]) {
      ctx.term = term;
      vm.runInContext('query = normalize(term)',ctx);
      assert.equal(ctx.fieldMatches(field),true,term);
      assert.equal(ctx.storyMatches(story),true,term);
      assert.ok(ctx.searchResults().includes('/concept-fables/' + story.id + '?lang=' + language));
    }
    assert.ok(ctx.searchResults().includes('/share/film/' + story.filmId));
    assert.ok(ctx.searchResults().includes('/share/song/' + track.id));
    vm.runInContext("query = 'zzzz-missing'; visibleFields = []",ctx);
    assert.equal(ctx.searchResults(),'');
    assert.equal(ctx.passesFilter(field,'missing-video'),false);
    assert.equal(ctx.passesFilter(field,'complete'),false);
    assert.equal(ctx.passesFilter(field,'video'),false);
    assert.throws(() => ctx.videoIndex({items:[{fieldName:'Test',slug:'invalid/',title:'Test'}]}));
  });
}
