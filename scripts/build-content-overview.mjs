import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { publicVideos } from '../functions/api/music/_videos.js';

const root = new URL('../', import.meta.url);
const source = await readFile(new URL('script.js', root), 'utf8');
function literal(name, kind = 'object') {
  const prefix = `const ${name} = `;
  const start = source.indexOf(prefix);
  const end = source.indexOf(kind === 'array' ? '\n];' : '\n};', start);
  if (start < 0 || end < start) throw new Error(`Missing overview source: ${name}`);
  return vm.runInNewContext(`(${source.slice(start + prefix.length, end + 2)})`, { readiness: { classified: 'Classified' } }, { timeout: 3000 });
}
const categories = literal('categories', 'array');
const origins = literal('subjectIntroStoriesZh20260628', 'array');
const fieldLabels = literal('publicFieldLabels');
const categorySongs = literal('categorySongTracks');
const groupSongs = literal('categoryGroupSongTracks');
const editions = literal('categoryGroupSongEditions');
const editionFields = literal('categorySongEditionFieldCodes');
// Evaluate the reader's actual placement function with only its catalog inputs.
// Group assignments alone do not describe the buttons on each field page.
const readerPlacement = source.match(/^function getFieldSongs\(field\) \{[\s\S]*?^\}/m);
if (!readerPlacement) throw new Error('Missing reader song placement rule');
const getFieldSongs = vm.runInNewContext(`(${readerPlacement[0]})`, {
  categorySongTracks: categorySongs, categoryGroupSongTracks: groupSongs,
  categoryGroupSongEditions: editions,
  categorySongFieldCodes: literal('categorySongFieldCodes'),
  categoryGroupSongFieldCodes: literal('categoryGroupSongFieldCodes'),
  categorySongEditionFieldCodes: editionFields,
}, { timeout: 3000 });
const topicLabels = literal('categorySongTopicLabelsZh');
const visibility = literal('publicContentVisibility');
const rebuilt = source.match(/const rebuiltSubjectIntroCategoryCodes = new Set\((\[[\s\S]*?\])\);/);
if (!rebuilt) throw new Error('Subject introduction visibility is missing');
const rebuiltCodes = new Set(JSON.parse(rebuilt[1]));
const context = vm.createContext({});
vm.runInContext(await readFile(new URL('content/field-fables.js', root), 'utf8'), context, { timeout: 5000 });
const fables = context.MAPKAI_FIELD_CONCEPT_FABLES;
const songCatalog = JSON.parse(await readFile(new URL('music/song-catalog.json', root), 'utf8'));
const administrative = /not further defined|not elsewhere classified|inter-disciplinary programmes|field unknown/i;
const slug = title => title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const songs = songCatalog.songs.map(s => ({ id: s.id, number: s.numberLabel, title: s.songName, subject: s.subjectName, concept: { en: s.conceptName, zh: topicLabels[s.conceptName] || s.conceptName }, language: s.language }));
const songIds = new Set(songs.map(s => s.id));
if (songIds.size !== songs.length) throw new Error('Duplicate recording in song catalog');
// The story reader links themes, related songs and music videos independently
// of the field player. A related recording may legitimately span two stories.
const themes = literal('storyThemeSongIds');
const films = literal('storyMusicVideos');
const editionIds = new Set(Object.values(editions).flat().map(song => song.id));
const filmIds = new Set(publicVideos().map(film => film.id));
const storyIds = new Set(fables.map(story => story.id));
const related = new Map();
for (const id of [...Object.keys(themes), ...Object.keys(films)]) {
  if (!storyIds.has(id)) throw new Error(`Media references unknown story ${id}`);
}
for (const [id, film] of Object.entries(films)) {
  if (!filmIds.has(film?.id)) throw new Error(`Missing public music video for ${id}`);
}
for (const song of literal('storyRelatedSongs', 'array')) {
  if (!songIds.has(song.id) || !Array.isArray(song.storyIds) || !song.storyIds.length) {
    throw new Error(`Invalid related recording ${song.id}`);
  }
  for (const id of song.storyIds) {
    if (!storyIds.has(id)) throw new Error(`Related recording references unknown story ${id}`);
    if (!related.has(id)) related.set(id, new Set());
    const ids = related.get(id);
    if (ids.has(song.id)) throw new Error(`Duplicate related recording ${song.id} for ${id}`);
    ids.add(song.id);
  }
}
const isFieldCoreFable = story => story?.collection === 'field-core-fables' && story?.status === 'approved';
function storyEntry(story) {
  const { id, fieldCode } = story;
  const ready = story.status === 'approved';
  const readable = ready && (visibility.articles || isFieldCoreFable(story));
  const theme = themes[id];
  if (Object.hasOwn(themes, id) && (!songIds.has(theme) || !editionIds.has(theme) || !editionFields[theme]?.includes(fieldCode))) {
    throw new Error(`Missing story theme in field ${fieldCode} for ${id}`);
  }
  return {
    id, title: { zh: story.titleZh, en: story.title }, concept: { zh: story.conceptNameZh, en: story.conceptName },
    ready, public: readable, newer: Boolean(story.module && story.moduleZh),
    themeSongId: readable ? theme ?? null : null,
    relatedSongIds: readable ? [...(related.get(id) ?? [])].filter(songId => songId !== theme) : [],
    filmId: readable ? films[id]?.id ?? null : null,
  };
}
const built = categories.map(category => {
  const origin = origins.find(item => item.code === category.code);
  const publicOrigin = Boolean(origin && (visibility.articles || rebuiltCodes.has(category.code)));
  const fields = category.groups.flatMap(group => group.fields.filter(([, title]) => !administrative.test(title)).map(([code, title, titleZh]) => {
    const stories = fables.filter(item => item.fieldCode === code).map(storyEntry);
    if (stories.length !== 3) throw new Error(`Expected three stories for ${code}`);
    const groupSongId = groupSongs[group.code]?.id || null;
    if (groupSongId && !songIds.has(groupSongId)) throw new Error(`Missing shared song for ${code}`);
    const fieldSongIds = getFieldSongs({ code }).map(song => song.id);
    if (new Set(fieldSongIds).size !== fieldSongIds.length || fieldSongIds.some(id => !songIds.has(id))) {
      throw new Error(`Missing or duplicate reader song for ${code}`);
    }
    return { code, title: { zh: fieldLabels.zh[code] || titleZh || title, en: title }, slug: `${code}-${slug(title)}`, group: group.code, groupSongId, fieldSongIds, stories };
  }));
  const songId = categorySongs[category.code]?.id || null;
  if (songId && !songIds.has(songId)) throw new Error(`Missing subject song ${category.code}`);
  return { code: category.code, title: { zh: category.chineseTitle, en: category.title }, songId,
    introduction: origin ? { id: `${category.code}-subject-intro`, title: { zh: origin.titleZh, en: origin.title }, ready: true, public: publicOrigin } : null, fields };
});
const fields = built.flatMap(c => c.fields);
const stories = fields.flatMap(f => f.stories);
if (built.length !== 11 || fields.length !== 80 || stories.length !== 240 || new Set(stories.map(s => s.id)).size !== stories.length) throw new Error('Overview coverage is incomplete');
const catalog = { schema: 'mapkai-content-overview.v1', categories: built, songs };
const json = JSON.stringify(catalog);
const inputs = await Promise.all(['app.js', 'graph.js', 'layout.js', 'link-routing.js', 'styles.css', 'index.html', 'english.json'].map(name => readFile(new URL(`toolbox/overview/${name}`, root))));
const revisionHash = createHash('sha256').update(json);
for (const input of inputs) revisionHash.update(input);
const revision = revisionHash.digest('hex').slice(0, 12);
const assetVersion = JSON.parse(await readFile(new URL('version.json', root), 'utf8')).version;
const target = new URL('public/toolbox/overview/', root);
await mkdir(new URL('en/', target), { recursive: true });
await mkdir(new URL('zh/', target), { recursive: true });
await mkdir(new URL('vendor/', target), { recursive: true });
for (const name of ['d3.v7.9.0.min.js', 'D3-LICENSE.txt']) await cp(new URL(`toolbox/overview/vendor/${name}`, root), new URL(`vendor/${name}`, target));
await writeFile(new URL('catalog.json', target), json + '\n');
await writeFile(new URL('toolbox/overview/catalog.json', root), json + '\n');
for (const name of ['app.js', 'graph.js', 'layout.js', 'link-routing.js', 'styles.css']) await cp(new URL(`toolbox/overview/${name}`, root), new URL(name, target));
const template = await readFile(new URL('toolbox/overview/index.html', root), 'utf8');
const translations = JSON.parse(await readFile(new URL('toolbox/overview/english.json', root), 'utf8'));
const localized = (html, language) => {
  if (language === 'en') {
    for (const [zh, en] of Object.entries(translations).sort((a,b) => b[0].length - a[0].length)) html = html.replaceAll(zh, en);
    html = html.replace('lang="zh-CN"', 'lang="en"').replace('lang="en">EN', 'lang="en" aria-current="true">EN').replace('lang="zh" aria-current="true"', 'lang="zh"').replaceAll('href="/toolbox/"', 'href="/toolbox/en/"');
    if (/[\u3400-\u9fff]/u.test(html.replaceAll('中文', ''))) throw new Error('Missing overview English translation');
  }
  return html.replaceAll('__CATALOG_REVISION__', revision).replace(/(\/(?:site-shell\.(?:css|js)|toolbox\/styles\.css))\?v=[^"']*/g, `$1?v=${assetVersion}`);
};
await writeFile(new URL('index.html', target), localized(template, 'en'));
await writeFile(new URL('en/index.html', target), localized(template, 'en'));
await writeFile(new URL('zh/index.html', target), localized(template, 'zh'));
console.log(`Built content overview: ${built.length} subjects, ${fields.length} fields, ${stories.length} stories and ${songs.length} songs.`);
console.log(`Music coverage: ${fields.filter(f => f.fieldSongIds.length).length} field pages with songs, ${fields.filter(f => f.groupSongId).length} fields with a group song.`);
