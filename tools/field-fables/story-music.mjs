// Compare the actual public data with the release the editor read, not with
// expectations inferred from the candidate itself.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');

// These tables are data literals in the browser bundle. Never run the bundle.
function table(source, name) {
  const marker = `const ${name} = `;
  const start = source.indexOf(marker);
  const end = source.indexOf('\n' + (name === 'storyRelatedSongs' ? ']' : '}') + ';', start);
  if (start < 0 || end < 0) throw new Error(`Missing music data: ${name}. Check the release version.`);
  const data = source.slice(start + marker.length, end + 2)
    .replace(/^(\s*)(id|title|context|zh|en):/gm, '$1"$2":')
    .replace(/,\s*(?=\n\s*[}\]])/g, '');
  return JSON.parse(data);
}

export function readStories(read) {
  const app = read('script.js');
  const themes = table(app, 'storyThemeSongIds');
  const related = table(app, 'storyRelatedSongs');
  const videos = table(app, 'storyMusicVideos');
  const fields = table(app, 'categorySongEditionFieldCodes');
  const editions = new Set(Object.values(table(app, 'categoryGroupSongEditions')).flat().map(song => song.id));
  const catalog = JSON.parse(read('music/song-catalog.json')).songs;
  const tracks = new Map(catalog.map(song => [song.id, song]));
  if (catalog.length !== tracks.size) throw new Error('Duplicate recording ID in music catalog');
  const body = read('content/field-fables.js').match(/globalThis\.MAPKAI_FIELD_CONCEPT_FABLES\s*=\s*(\[[\s\S]*\]);\s*$/);
  if (!body) throw new Error('Missing story bundle');
  const articles = JSON.parse(body[1]);
  const stories = new Map();
  for (const article of articles) {
    const { id, fieldCode } = article;
    if (!id || stories.has(id)) throw new Error(`Invalid or duplicate story ID: ${id}`);
    const theme = themes[id];
    if (theme && (!editions.has(theme) || !fields[theme]?.includes(fieldCode))) {
      throw new Error(`${id}: theme unavailable in this subject: ${theme}`);
    }
    function recording(songId) {
      const song = tracks.get(songId);
      if (!song) throw new Error(`${id}: unknown recording ${songId}`);
      return { id: songId, number: song.number, title: song.songName, url: `https://www.mapkai.com/share/song/${songId}?lang=en` };
    }
    const music = {
      theme: theme ? recording(theme) : null,
      related: related.filter(song => song.storyIds.includes(id)).map(song => recording(song.id)),
      video: videos[id] ?? null
    };
    stories.set(id, { article, music });
  }
  for (const id of [...Object.keys(themes), ...Object.keys(videos), ...related.flatMap(song => song.storyIds)]) {
    if (!stories.has(id)) throw new Error(`Music references missing story: ${id}`);
  }
  return stories;
}

export function readRelease(ref) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const commit = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
  return { commit, stories: readStories(file => git('show', commit + ':public/' + file)) };
}

export function compareStories(before, after) {
  const problems = [];
  for (const [id, old] of before) {
    const current = after.get(id);
    if (!current) {
      problems.push(`${id}: missing story`);
      continue;
    }
    for (const key of ['categoryCode', 'fieldCode', 'conceptName', 'conceptNameZh']) {
      if (current.article[key] !== old.article[key]) problems.push(`${id}: changed ${key}`);
    }
    for (const key of ['theme', 'related']) {
      if (!isDeepStrictEqual(current.music[key], old.music[key])) problems.push(`${id}: changed ${key} recordings`);
    }
    if (current.music.video?.id !== old.music.video?.id) problems.push(`${id}: changed music video`);
  }
  if (problems.length) throw new Error(problems.join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const ref = process.argv[2];
  if (!ref) throw new Error('Provide the Git commit of the original production release.');
  const { commit, stories } = readRelease(ref);
  const candidate = readStories(file => {
    const source = readFileSync(resolve(root, file), 'utf8');
    if (source !== readFileSync(resolve(root, 'public', file), 'utf8')) throw new Error(`Stale public mirror: ${file}`);
    return source;
  });
  compareStories(stories, candidate);
  const rows = [...stories.values()].map(row => row.music);
  console.log(JSON.stringify({ commit, stories: rows.length, themes: rows.filter(m => m.theme).length,
    relatedLinks: rows.reduce((n, m) => n + m.related.length, 0), videos: rows.filter(m => m.video).length,
    withoutSongs: rows.filter(m => !m.theme && !m.related.length).length }));
}
