const zh = document.documentElement.lang.startsWith('zh');
const language = zh ? 'zh' : 'en';
try { localStorage.setItem('mapkaiLanguageV3', language); } catch {}
const $ = id => document.getElementById(id);
const pick = value => value?.[language] || value?.en || value?.zh || '';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const words = {
  loading: ['读取中', 'Loading'], failed: ['目录暂时无法读取', 'Directory temporarily unavailable'],
  music: ['音乐', 'Music'], video: ['视频', 'Video'], stories: ['故事', 'Stories'],
  ready: ['已有', 'Available'], missing: ['待补', 'Not yet available'], unknown: ['尚未核实', 'Not yet verified'],
  shared: ['分组共享歌曲', 'Shared group song'], pending: ['已有稿件 · 暂未开放', 'Draft ready · Not open for reading'],
  newer: ['当前版本', 'Current version'], older: ['较早版本', 'Earlier version'],
  openSubject: ['进入学科', 'Open subject'], readIntro: ['阅读学科导论', 'Read the introduction'],
  openMap: ['知识地图', 'Knowledge map'],
  watch: ['预览总览视频', 'Preview overview'], listen: ['听主题歌', 'Play theme song'],
  openField: ['进入小学科', 'Open field'], watchField: ['预览学科视频', 'Preview video'],
  read: ['阅读故事', 'Read story'], fieldMusic: ['学科页歌曲', 'Field songs'],
  prepared: ['故事稿已备', 'Story drafts ready'], open: ['可阅读', 'Open for reading'],
  draft: ['草稿版本', 'Draft version'], songCollection: ['歌曲', 'Songs'],
  introCollection: ['可读学科导论', 'Readable introductions'], videoCollection: ['学科视频', 'Subject videos'],
  films: ['MV 作品', 'Music video works'], preview: ['含待审预览', 'Includes previews under review'],
  noVideos: ['视频目录暂时无法读取，视频覆盖率待核实。', 'Video coverage is unavailable. Try reloading this page.'],
  liveVideos: ['学科视频为待审预览，尚未通过完整审核。', 'Video availability follows the current public directory. A preview is not a full review approval.'],
  catalogFailure: ['内容目录暂时无法载入，请稍后重新打开。', 'The content directory could not be loaded. Please reopen this page later.'],
};
const t = key => words[key][zh ? 0 : 1];
const localizedPath = path => `${path}${path.includes('?') ? '&' : '?'}lang=${language}`;
const anchor = (path, label, extra = '') => `<a href="${esc(localizedPath(path))}"${extra}>${esc(label)}</a>`;
let catalog;
let videos = null;
let films = null;
let videoFailed = false;
let filmFailed = false;
let songsCurrent = false;
let query = '';
let filter = 'all';
let songsById = new Map();
let mindMap;
let expandedAll = true;
let selected = 'root';
let selectionReturn = null;
let fields = [], stories = [], visibleFields = [];
let resultsOpen = false;
let storyFilter = 'all';
let newestFirst = true;
const storyFields = new Map(), songStories = new Map();
const storyLabels = {
  all: zh ? '全部故事' : 'All stories',
  paired: zh ? '已配歌' : 'With music',
  theme: zh ? '有主题曲' : 'Theme song',
  related: zh ? '仅有相关歌曲' : 'Related songs only',
  none: zh ? '还未配歌' : 'No song',
  film: zh ? '有 MV' : 'With a music video',
};

export function videoIndex(payload) {
  if (!Array.isArray(payload?.items) || payload.items.length > 150) throw new Error('Invalid video directory');
  const output = new Map();
  for (const item of payload.items) {
    if (typeof item.fieldName !== 'string' || !item.fieldName || typeof item.title !== 'string'
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug || '') || output.has(item.fieldName)) throw new Error('Invalid video identity');
    output.set(item.fieldName, { slug: item.slug, title: item.title });
  }
  return output;
}
function videoFor(item) { return videos === null ? undefined : videos.get(item.title.en) || null; }
// Older cached catalogs only recorded the group song. Keep that information
// separate and show unknown placement until field IDs are available.
function groupSong(field) { return songsById.get(field.groupSongId ?? field.songId); }
function fieldSongs(field) {
  return Array.isArray(field.fieldSongIds) ? field.fieldSongIds.map(id => songsById.get(id)).filter(Boolean) : [];
}
function hasFieldMusic(field) { return Array.isArray(field.fieldSongIds) ? fieldSongs(field).length > 0 : undefined; }
function fieldScore(field) {
  const v = videoFor(field), music = hasFieldMusic(field);
  return v === undefined || music === undefined ? null : Number(music) + Number(Boolean(v)) + Number(field.stories.every(s => s.public));
}
function songAnchor(id, label) { return anchor(`/share/song/${id}`, label); }
function watchAnchor(video, label) { return video ? anchor(`/share/video/${video.slug}`, label) : `<span>${esc(video === undefined ? (zh?'视频待核实':'Video unverified') : (zh?'视频待补':'Video needed'))}</span>`; }
function graphSignal(ready, label, shared = false) {
  return {ready, shared, label:`${label}: ${ready === undefined ? t('unknown') : ready ? t('ready') : t('missing')}${shared ? ` · ${t('shared')}` : ''}`};
}
function graphSignals(field, stories) {
  const songs = fieldSongs(field), video = videoFor(field);
  const usesShared = songs.some(song => song.id === groupSong(field)?.id);
  return [graphSignal(hasFieldMusic(field),t('fieldMusic'),usesShared),graphSignal(video===undefined?undefined:Boolean(video),t('video')),graphSignal(stories,t('stories'))];
}
function renderFieldMusic(field) {
  const songs = fieldSongs(field), shared = groupSong(field);
  const status = hasFieldMusic(field) === undefined ? t('unknown') : songs.length || (zh ? '暂无歌曲' : 'No songs');
  const links = songs.map(song => songAnchor(song.id, `${song.number} ${song.title}`)).join('');
  return `<p>${esc(t('fieldMusic'))} · ${esc(status)}</p><div class="overview-resource-links">${links}</div>
    <p>${esc(t('shared'))} · ${esc(shared ? `${shared.number} ${shared.title}` : t('missing'))}</p>`;
}

function storySongs(story) {
  if (!story.public) return [];
  return [story.themeSongId, ...(story.relatedSongIds || [])].map(id => songsById.get(id)).filter(Boolean);
}
function musicType(story) {
  if (!story.public || !Array.isArray(story.relatedSongIds)) return 'unknown';
  if (songsById.has(story.themeSongId)) return 'theme';
  return storySongs(story).length ? 'related' : 'none';
}
function filmFor(story) {
  return story.public && story.filmId && films?.find(film => film.id === story.filmId);
}
function indexContent() {
  fields = catalog.categories.flatMap(c => c.fields);
  stories = fields.flatMap(f => f.stories).filter(s => s.public);
  for (const field of fields) {
    for (const story of field.stories) {
      storyFields.set(story.id, field);
      for (const song of storySongs(story)) {
        if (!songStories.has(song.id)) songStories.set(song.id, []);
        songStories.get(song.id).push(story);
      }
    }
  }
}

const normalize = text => String(text).normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").trim();
function matches(...values) {
  return !query || values.flat(Infinity).some(value => value && normalize(value).includes(query));
}
function songMatches(song) {
  return song && (matches(song.number, song.title, song.subject, Object.values(song.concept))
    || query === '#' + song.number || matches(song.number + ' ' + song.title));
}
function storyMatches(story) {
  return matches(story.id, Object.values(story.title), Object.values(story.concept))
    || storySongs(story).some(songMatches) || matches(Object.values(filmFor(story)?.title || {}));
}
function fieldMatches(field, key = filter) {
  if (matches(field.code, Object.values(field.title), videoFor(field)?.title)) return true;
  if (field.stories.some(s => matches(s.id, Object.values(s.title), Object.values(s.concept)))) return true;
  if (key === 'shared-music') return Boolean(songMatches(groupSong(field)));
  if (key === 'music') return fieldSongs(field).some(songMatches);
  return fieldSongs(field).some(songMatches) || field.stories.some(storyMatches);
}
function categoryMatches(category) {
  return matches(Object.values(category.title), Object.values(category.introduction?.title || {}), videoFor(category)?.title);
}
function passesFilter(field, key = filter) {
  switch (key) {
    case 'complete': return fieldScore(field) === 3;
    case 'video': return Boolean(videoFor(field));
    case 'music': return hasFieldMusic(field) === true;
    case 'missing-music': return hasFieldMusic(field) === false;
    case 'shared-music': return Boolean(groupSong(field));
    case 'missing-video': return videoFor(field) === null;
    case 'older': return field.stories.some(story => !story.newer);
    case 'unpaired': return field.stories.some(story => musicType(story) === 'none');
    default: return true;
  }
}
function filterOptions() {
  const unknown = fields.some(field => hasFieldMusic(field) === undefined);
  const options = [
    ['all', zh ? '全部学科' : 'All fields'],
    ['complete', zh ? '三项齐全' : 'All three', !videos || unknown],
    ['missing-music', zh ? '学科页无歌' : 'No field songs', unknown],
    ['missing-video', zh ? '缺视频' : 'No video', !videos],
    ['unpaired', zh ? '有故事未配歌' : 'Missing story songs', stories.some(s => musicType(s) === 'unknown')],
    ['video', zh ? '有视频' : 'With video', !videos],
    ['music', zh ? '学科页有歌' : 'With field songs', unknown],
    ['shared-music', zh ? '有共享曲' : 'Group song'],
  ];
  if (fields.some(f => passesFilter(f,'older'))) options.push(['older', zh ? '含早期故事' : 'Earlier stories']);
  return options;
}
function renderFilters() {
  const nav = $('overview-filters');
  for (const [key,label,disabled] of filterOptions()) {
    let button = nav.querySelector(`[data-filter="${key}"]`);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.dataset.filter = key;
      button.innerHTML = `<span>${esc(label)}</span><strong></strong>`;
      nav.append(button);
    }
    const count = disabled ? '—' : fields.filter(f => passesFilter(f,key)).length;
    button.querySelector('strong').textContent = count;
    button.setAttribute('aria-label', zh ? `${label}，${count} 个学科` : `${label}, ${count} fields`);
    button.disabled = Boolean(disabled);
    button.setAttribute('aria-pressed', String(filter === key));
  }
}
function availability(field) {
  const video = videoFor(field), music = hasFieldMusic(field), missing = [];
  if (music === undefined) missing.push(t('unknown'));
  else if (!music) missing.push(zh ? '学科页无歌' : 'No field songs');
  if (video === undefined) missing.push(zh ? '视频待核实' : 'Video unverified');
  else if (!video) missing.push(zh ? '缺视频' : 'No video');
  if (!field.stories.every(s => s.public)) missing.push(zh ? '部分故事未开放' : 'Stories pending');
  return missing.join(' · ') || (zh ? '三项齐全' : 'All three available');
}
function renderCounts() {
  const count = fields.length, total = fields.flatMap(f => f.stories).length;
  const open = stories.length, current = stories.filter(s => s.newer).length;
  const types = stories.map(musicType);
  const paired = types.includes('unknown') ? null : types.filter(type => type !== 'none').length;
  const theme = types.filter(type => type === 'theme').length;
  const music = fields.some(f => hasFieldMusic(f) === undefined) ? null : fields.filter(hasFieldMusic).length;
  const shared = fields.filter(groupSong).length;
  const covered = videos && fields.filter(f => videoFor(f)).length;
  const introCount = catalog.categories.filter(c => c.introduction?.public).length;
  const works = films && new Set(films.map(f => f.title.en.replace(/\s*\(Draft \d+\)$/, '').toLowerCase())).size;
  $('scope').textContent = zh ? `${catalog.categories.length} 大类 · ${count} 学科` : `${catalog.categories.length} subjects · ${count} fields`;
  const coverage = value => value === null ? t('unknown') : zh ? `覆盖 ${value}/${count} 科` : `${value}/${count} fields`;
  const stats = [
    ['stories', t('stories'), open, open, total, zh ? `${current} 篇双语新版` : `${current} bilingual editions`, 'story-library'],
    ['paired', zh ? '故事有歌' : 'With music', paired, paired, open,
      paired === null ? t('unknown') : zh ? `${theme} 篇有主题曲` : `${theme} theme songs`, 'story-library'],
    ['music', zh ? '歌曲录音' : 'Recordings', catalog.songs.length, music, count, coverage(music), 'music-library'],
    ['video', zh ? '视频预览' : 'Previews', videos?.size, covered, count, videos ? coverage(covered) : t(videoFailed?'unknown':'loading'), 'video'],
    ['films', zh ? 'MV 作品' : 'Music videos', works, null, null, films ? (zh ? `${films.length} 个版本` : `${films.length} versions`) : t(filmFailed?'failed':'loading'), 'film-library'],
  ];
  $('content-counts').innerHTML = stats.map(([key,label,n,done,max,note,target]) => {
    const ratio = done === null ? t('unknown') : `${done} / ${max} · ${max ? Math.round(done / max * 1000) / 10 : 0}%`;
    const hint = `${label} · ${note}${max ? ' · ' + ratio : ''}`;
    return `<button type="button" class="overview-progress" data-progress="${key}" data-target="${target}" title="${esc(hint)}"${key==='video' && !videos ? ' disabled' : ''}>
      <span class="metric"><strong>${n ?? '—'}</strong>${esc(label)}</span>
      <small>${esc(note)}</small>
      ${max ? `<progress max="${max}"${done === null ? '' : ` value="${done}"`} aria-label="${esc(label)}" aria-valuetext="${ratio}"></progress>` : ''}
    </button>`;
  }).join('');
  $('coverage').textContent = zh
    ? `${introCount} 篇学科导论，${open} / ${total} 篇故事可阅读。三项齐全表示学科页有歌、有视频预览且三篇故事均已开放。`
    : `${introCount} introductions and ${open} of ${total} stories are open. All three means field songs, a video preview and three readable stories.`;
  $('music-status').textContent = (zh
    ? `${music ?? '—'} 科在学科页有歌，${shared} 科所在分组有共享曲。故事配歌单独统计，每篇只计一次。`
    : `${music ?? '—'} field pages have songs. ${shared} fields have a group song. Each story with music counts once, even with multiple recordings.`)
    + (songsCurrent ? '' : zh ? ' 歌曲使用目录快照。' : ' Using the recording snapshot.');
  $('video-status').textContent = videos ? t('liveVideos') : t(videoFailed ? 'noVideos' : 'loading');
}


function storyDotClass(story) {
  return `resource-dot small ${story.ready ? 'on' + (story.newer ? '' : ' earlier') : 'missing'}`;
}
function storyNode(story) {
  return {id: 'story-' + story.id, kind: 'story', item: story, label: pick(story.title)};
}
function storyMedia(story) {
  const film = filmFor(story);
  const links = storySongs(story).map(song => {
    const kind = song.id === story.themeSongId ? (zh ? '主题曲' : 'Theme') : (zh ? '相关歌曲' : 'Related');
    return songAnchor(song.id, `♫ ${kind} · ${song.number} ${song.title}`);
  });
  if (film) links.push(anchor('/share/film/' + film.id, '▶ MV · ' + pick(film.title)));
  return links.length ? `<div class="story-media">${links.join('')}</div>` : '';
}
function storyEntry(story, context = '') {
  const status = story.public ? (story.newer ? t('open') : t('older')) : t('pending');
  const label = [context, pick(story.title), pick(story.concept),status].filter(Boolean).join(' · ');
  const info = [context, pick(story.concept), !story.public || !story.newer ? status : '',
    musicType(story) === 'none' ? storyLabels.none : ''].filter(Boolean).join(' · ');
  const title = `<strong>${esc(pick(story.title))}</strong><small>${esc(info)}</small>`;
  const link = story.public ? `<a href="${esc(localizedPath('/concept-fables/' + story.id))}" aria-label="${esc(label)}">${title}</a>` : title;
  return `<article class="story-entry"><i class="${storyDotClass(story)}" aria-hidden="true"></i>${link}${storyMedia(story)}</article>`;
}
function fieldButton(field) {
  return `<button type="button" class="field-result" data-field="${field.code}"><span>${field.code}</span>${esc(pick(field.title))}<span aria-hidden="true">→</span></button>`;
}
function renderSelection(node) {
  const item = node.item;
  let links = [], note = '', content = '', path, parent;
  if (node.kind === 'category') {
    path = '/categories/' + item.code;
    parent = zh ? '学科大类' : 'Subject';
    links = [anchor(path,t('openSubject')), anchor('/map?subject=' + item.code,t('openMap')),
      item.introduction?.public ? anchor('/lens-stories/' + item.introduction.id,t('readIntro')) : '',
      watchAnchor(videoFor(item),t('watch')), songsById.has(item.songId) ? songAnchor(item.songId,t('listen')) : ''];
    note = item.introduction?.public ? pick(item.introduction.title) : '';
    content = item.fields.filter(f => visibleFields.includes(f)).map(f => fieldButton(f) + `<small>${esc(availability(f))}</small>`).join('');
  } else {
    const isStory = node.kind === 'story';
    const field = isStory ? storyFields.get(item.id) : item;
    const category = catalog.categories.find(c => c.fields.includes(field));
    const fieldPath = '/fields/' + field.slug;
    parent = `${field.code} · ${pick(isStory ? field.title : category.title)}`;
    path = isStory ? (item.public ? '/concept-fables/' + item.id : '') : fieldPath;
    links = [isStory && item.public ? anchor(path,t('read')) : '',anchor(fieldPath,t('openField')),
      anchor('/categories/' + category.code,t('openSubject')),anchor('/map?subject=' + category.code,t('openMap')),
      watchAnchor(videoFor(field),t('watchField'))];
    note = isStory ? `${pick(item.concept)} · ${t(item.newer?'newer':'older')} · ${t(item.public?'open':'pending')}` : availability(field);
    content = (isStory ? storyMedia(item) : '') + field.stories.filter(s => !isStory || s !== item).map(s => storyEntry(s)).join('') + renderFieldMusic(field);
  }
  const heading = path ? anchor(path,node.label + ' ↗') : esc(node.label);
  showPanel(node.id, `<span>${esc(parent)}</span><h3>${heading}</h3>`,
    `<div class="overview-resource-links">${links.filter(Boolean).join('')}</div><p>${esc(note)}</p>${content}`);
}
function showPanel(id,heading,body) {
  const panel = $('map-selection');
  const back = id !== 'results' && resultsOpen;
  const close = zh ? '关闭详情' : 'Close details';
  const markup = `<div class="selection-heading"><button type="button" id="selection-close" aria-label="${close}">×</button>
    ${back ? `<button type="button" id="back-results">← ${zh?'返回结果':'Back to results'}</button>` : ''}${heading}</div>
    <div class="selection-content">${body}</div>`;
  if (panel.lastMarkup !== markup || panel.hidden) {
    panel.lastMarkup = markup;
    const active = panel.contains(document.activeElement) ? document.activeElement : null;
    const before = panel.scrollTop;
    panel.innerHTML = markup;
    panel.scrollTop = panel.dataset.item === id && !panel.hidden ? before : 0;
    if (active) {
      const replacement = [...panel.querySelectorAll('button,a')].find(el =>
        (el.id && el.id === active.id) || (el.href && el.href === active.href) || (el.dataset.field && el.dataset.field === active.dataset.field));
      (replacement || panel).focus({preventScroll:true});
    }
  }
  panel.dataset.item = id;
  panel.hidden = false;
}
function searchResults() {
  const entries = [];
  if (query) {
    const storyHits = visibleFields.flatMap(f => f.stories).filter(s => s.public && storyMatches(s));
    const allowed = filter === 'all' ? null : new Set(visibleFields.flatMap(field =>
      [...fieldSongs(field), ...field.stories.flatMap(storySongs), ...(filter === 'shared-music' ? [groupSong(field)] : [])].filter(Boolean).map(s => s.id)));
    const tracks = catalog.songs.filter(s => (!allowed || allowed.has(s.id)) && songMatches(s));
    const videosFound = (films || []).filter(f => matches(Object.values(f.title)) &&
      (!allowed || visibleFields.some(field => field.stories.some(s => s.filmId === f.id))));
    if (tracks.length) entries.push(`<h4>${t('songCollection')} · ${tracks.length}</h4>` + tracks.map(s => songAnchor(s.id, s.number + ' ' + s.title)).join(''));
    if (videosFound.length) entries.push(`<h4>MV · ${videosFound.length}</h4>` + videosFound.map(f => anchor('/share/film/' + f.id,pick(f.title))).join(''));
    if (storyHits.length) entries.push(`<h4>${t('stories')} · ${storyHits.length}</h4>` + storyHits.map(s => storyEntry(s,pick(storyFields.get(s.id).title))).join(''));
  }
  if (visibleFields.length) {
    entries.push(`<h4>${zh ? '学科' : 'Fields'} · ${visibleFields.length}</h4>` + visibleFields.map(f => {
      const extra = filter === 'unpaired' ? f.stories.filter(s => musicType(s) === 'none').map(s => storyEntry(s)).join('') : '';
      return fieldButton(f) + extra;
    }).join(''));
  }
  return entries.join('');
}
function updatePanel(node) {
  const filtered = Boolean(query || filter !== 'all');
  const results = filtered && (resultsOpen || !visibleFields.length) ? searchResults() : '';
  const count = visibleFields.length;
  const label = zh ? `${count} 个学科` : `${count} ${count === 1 ? 'field' : 'fields'}`;
  const active = node && node.kind !== 'root';
  $('directory-results').textContent = label;
  $('show-results').parentElement.hidden = !filtered;
  $('show-results').hidden = !results && !count;
  $('show-results').textContent = (zh ? '查看结果' : 'Results') + (count ? ' · ' + label : '');
  $('show-results').setAttribute('aria-expanded',String(resultsOpen && !active));
  $('overview-empty').hidden = Boolean(count || results) || !filtered || active;
  if (active) renderSelection(node);
  else if (resultsOpen && results) {
    const heading = $('overview-search').value.trim() || filterOptions().find(([key]) => key === filter)?.[1];
    showPanel('results', `<h3>${esc(heading)}</h3>`,results);
  } else $('map-selection').hidden = true;
}

function renderTree() {
  const filtered = Boolean(query || filter !== 'all');
  const detailed = expandedAll || filtered;
  const root = {id:'root',kind:'root',label:'MapKAI',description:zh?'MapKAI，返回全景':'MapKAI, reset the map'};
  const nodes = [root];
  visibleFields = [];
  const categories = catalog.categories.map(category => {
    const total = category.fields.length;
    const complete = category.fields.filter(f => fieldScore(f) === 3).length;
    const categoryHit = categoryMatches(category);
    const matching = category.fields.filter(f => (categoryHit || fieldMatches(f)) && passesFilter(f));
    visibleFields.push(...matching);
    const label = pick(category.title);
    const subtitle = videos ? (zh ? `${total} 科 · ${complete} 科三项齐全` : `${total} fields · ${complete} complete`) : t('unknown');
    const branch = {id:'category-'+category.code,kind:'category',item:category,label,complete,total,matched:!!matching.length,description:label + '. ' + subtitle};
    nodes.push(branch);
    if (detailed) branch.children = category.fields.map(field => {
      const children = field.stories.map(storyNode);
      const signals = graphSignals(field,field.stories.every(s => s.public));
      const storySignals = children.map(child => {
        const s = child.item;
        const status = [pick(s.title), t(s.newer?'newer':'older'), t(s.public?'open':s.ready?'pending':'missing'),
          storyLabels[musicType(s)]].filter(Boolean);
        const hit = filter === 'unpaired' ? musicType(s) === 'none' : query && storyMatches(s);
        return {id:s.id,ready:s.ready,newer:s.newer,node:child,label:status.join(' · '),hit:Boolean(hit)};
      });
      const description = [pick(field.title),availability(field),...signals.map(s=>s.label),...storySignals.map(s=>s.label)].join('. ');
      const node = {id:'field-'+field.code,kind:'field',item:field,category,label:pick(field.title),score:fieldScore(field),
        matched:matching.includes(field),signals,storySignals,description};
      nodes.push(...children,node);
      return node;
    });
    return branch;
  });
  const active = nodes.find(n => n.id === selected) || root;
  selected = active.id;
  const frame = $('map-frame');
  frame.dataset.activeFilter = filter;
  frame.dataset.filtered = String(filtered);
  updatePanel(active);
  mindMap.render({root,categories,selected,viewKey:JSON.stringify([query,filter,detailed,resultsOpen,visibleFields.map(f=>f.code)]),
    searching:filtered,filtered});
  renderFilters();
  $('map-expand').textContent = zh ? (detailed ? '只看大类' : '展开学科') : (detailed ? 'Subjects only' : 'All fields');
  $('map-expand').setAttribute('aria-pressed',String(!detailed));
  const select = $('overview-subject');
  if (select.options.length === 1) for (const c of categories) select.add(new Option(pick(c.item.title),c.item.code));
  for (const c of categories) select.querySelector(`[value="${c.item.code}"]`).disabled = !c.matched;
  select.value = active.kind === 'category' ? active.item.code : '';
  syncLocation(active);
}


function libraryFilters() {
  const values = [['all', stories], ['paired', stories.filter(s => storySongs(s).length)], ...['theme','related','none'].map(type => [type,stories.filter(s => musicType(s) === type)])];
  if (films) values.push(['film', stories.filter(filmFor)]);
  return values;
}
function renderLibraries() {
  const counts = libraryFilters();
  if (!counts.some(([key]) => key === storyFilter)) storyFilter = 'all';
  const list = counts.find(([type]) => type === storyFilter)[1];
  $('story-count').textContent = zh ? `${stories.length} 篇 · ${counts[2][1].length} 篇有主题曲` : `${stories.length} stories · ${counts[2][1].length} with theme songs`;
  if ($('story-library').open) {
    $('story-filters').innerHTML = counts.map(([key,rows]) =>
      `<button type="button" aria-pressed="${storyFilter === key}" data-story-filter="${key}">${storyLabels[key]} · ${rows.length}</button>`).join('');
    $('story-list').innerHTML = list.map(s => storyEntry(s,pick(storyFields.get(s.id).title))).join('');
  }
  $('song-count').textContent = zh ? `${catalog.songs.length} 条录音` : `${catalog.songs.length} recordings`;
  if ($('music-library').open) {
    const ordered = [...catalog.songs].sort((a,b) => (newestFirst ? -1 : 1) * (Number(a.number)-Number(b.number)));
    $('song-order').textContent = newestFirst ? (zh ? '最新在前' : 'Newest first') : (zh ? '最早在前' : 'Oldest first');
    $('song-order').setAttribute('aria-pressed',String(newestFirst));
    $('song-list').innerHTML = ordered.map(song => {
      const reading = (songStories.get(song.id) || []).map(s => anchor('/concept-fables/'+s.id, (zh?'读故事 · ':'Read · ') + pick(s.title))).join('');
      return `<article class="overview-song">${songAnchor(song.id, song.number+' '+song.title)}<p>${esc(song.subject)} · ${esc(pick(song.concept))}</p><div class="story-media">${reading}</div></article>`;
    }).join('');
  }
  $('film-count').textContent = films ? (zh ? `${films.length} 个创作版本` : `${films.length} versions`) : t(filmFailed?'failed':'loading');
  if (films && $('film-library').open) $('film-list').innerHTML = films.map(f => {
    const reading = stories.filter(s => s.filmId === f.id).map(s => anchor('/concept-fables/' + s.id, (zh?'读故事 · ':'Read · ') + pick(s.title))).join('');
    return `<article class="overview-film"><h3>${anchor('/share/film/' + f.id,pick(f.title))}</h3>
      <p>${esc(f.version)} · ${f.qualities.length} ${zh?'种画质':'quality options'}</p><div class="story-media">${reading}</div></article>`;
  }).join('');
}
function syncLocation(node) {
  const url = new URL(location.href);
  for (const key of ['subject','field','story','filter','q']) url.searchParams.delete(key);
  if (query) url.searchParams.set('q',$('overview-search').value.trim());
  if (filter !== 'all') url.searchParams.set('filter',filter);
  if (node.kind === 'story') url.searchParams.set('story',node.item.id);
  if (node.kind === 'field') url.searchParams.set('field',node.item.code);
  if (node.kind === 'category') url.searchParams.set('subject',node.item.code);
  if (url.href !== location.href) history.replaceState(history.state,'',url);
  url.searchParams.delete('lang');
  for (const link of document.querySelectorAll('.language-switch a[lang]')) {
    link.href = (link.lang === 'zh' ? '/toolbox/overview/zh/' : '/toolbox/overview/') + url.search + url.hash;
  }
}
function changeView(key, value, expanded = true) {
  query = normalize(value);
  filter = key;
  expandedAll = expanded;
  selected = 'root';
  resultsOpen = Boolean(query || key !== 'all');
  selectionReturn = null;
  $('overview-search').value = value;
  renderTree();
}
function resetMap() {
  changeView('all','');
  mindMap.fit();
}
function closeSelection() {
  if ($('map-selection').hidden) return;
  const previous = selectionReturn;
  selected = 'root';
  resultsOpen = false;
  renderTree();
  const target = previous?.kind === 'story' ? $('content-map').querySelector(`[data-story-id="${previous.item.id}"]`)
    : previous ? $('content-map').querySelector(`[data-node="${previous.id}"]`) : $('overview-search');
  target?.focus({preventScroll:true});
}
function activateNode(node, event) {
  if (node.kind === 'root') return resetMap();
  if (event?.type === 'click') {
    if (node.kind === 'story' && node.item.public) { location.href = localizedPath('/concept-fables/' + node.item.id); return; }
    if (selected === node.id && node.kind === 'category') { location.href = localizedPath('/categories/' + node.item.code); return; }
    if (selected === node.id && node.kind === 'field') { location.href = localizedPath('/fields/' + node.item.slug); return; }
  }
  selected = node.id;
  selectionReturn = node;
  expandedAll = true;
  renderTree();
  $('map-selection').focus({preventScroll:true});
  if (node.kind === 'category') mindMap.focusCategory(node.item.code);
  else mindMap.focusNode(node.kind === 'field' ? node.id : 'field-' + storyFields.get(node.item.id).code);
}
function selectField(field) {
  if (field) activateNode({id:'field-'+field.code,kind:'field',item:field});
}
function selectSubject(code) {
  const item = catalog.categories.find(c => c.code === code);
  if (item) activateNode({id:'category-'+code,kind:'category',item});
  else { closeSelection(); mindMap.fit(); }
}
function openResults() {
  selected = 'root';
  selectionReturn = null;
  resultsOpen = true;
  renderTree();
  $('map-selection').focus({preventScroll:true});
}
function bindControls() {
  const nav = $('map-navigation'), toggle = $('map-nav-toggle');
  toggle.addEventListener('click', () => { nav.open = !nav.open; });
  nav.addEventListener('toggle', () => toggle.setAttribute('aria-expanded',String(nav.open)));
  const input = $('overview-search');
  let scheduled;
  input.addEventListener('input',event => {
    if (event.isComposing) return;
    cancelAnimationFrame(scheduled);
    scheduled = requestAnimationFrame(() => changeView(filter,input.value));
  });
  input.addEventListener('keydown',event => {
    if (event.key === 'Enter' && !event.isComposing) {
      cancelAnimationFrame(scheduled);
      if (query !== normalize(input.value)) changeView(filter,input.value);
      if (!$('show-results').hidden) openResults();
    }
  });
  $('overview-filters').addEventListener('click',event => {
    const button = event.target.closest('[data-filter]');
    if (!button || button.disabled) return;
    const key = button.dataset.filter;
    changeView(filter === key ? 'all' : key, input.value);
  });
  $('overview-subject').addEventListener('change',event => selectSubject(event.target.value));
  $('overview-reset').addEventListener('click',resetMap);
  $('map-home').addEventListener('click',resetMap);
  $('show-results').addEventListener('click',openResults);
  $('map-expand').addEventListener('click',() => changeView('all','',!expandedAll));
  $('map-selection').addEventListener('click',event => {
    if (event.target.closest('#selection-close')) return closeSelection();
    if (event.target.closest('#back-results')) return openResults();
    const button = event.target.closest('[data-field]');
    if (button) selectField(fields.find(f => f.code === button.dataset.field));
  });
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && event.target !== input) closeSelection();
  });
  $('content-counts').addEventListener('click',event => {
    const button = event.target.closest('[data-target]');
    if (!button || button.disabled) return;
    const target = button.dataset.target;
    if (target === 'video') { changeView('video',''); return; }
    if (target === 'story-library') storyFilter = button.dataset.progress === 'paired' ? 'paired' : 'all';
    $(target).open = true;
    renderLibraries();
    $(target).querySelector('summary').focus({preventScroll:true});
    $(target).scrollIntoView({block:'start'});
  });
  $('story-filters').addEventListener('click',event => {
    const button = event.target.closest('[data-story-filter]');
    if (!button) return;
    storyFilter = button.dataset.storyFilter;
    renderLibraries();
    $('story-filters').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  });
  $('song-order').addEventListener('click',() => { newestFirst = !newestFirst; renderLibraries(); });
  for (const library of document.querySelectorAll('.overview-library')) {
    library.addEventListener('toggle',() => { if (library.open) renderLibraries(); });
    if (location.hash === '#' + library.id) library.open = true;
  }
}

async function json(url) {
  const response = await fetch(url,{cache:'no-cache', credentials:'same-origin',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error('Directory unavailable');
  return response.json();
}
function refreshSongs(payload) {
  if (!Array.isArray(payload?.songs) || !payload.songs.length || payload.songs.some(s =>
    !/^[a-f0-9-]{36}$/i.test(s.id || '') || typeof s.songName !== 'string' || typeof s.subjectName !== 'string' ||
    typeof s.conceptName !== 'string' || !s.numberLabel) || new Set(payload.songs.map(s=>s.id)).size !== payload.songs.length)
    throw new Error('Invalid songs');
  catalog.songs = payload.songs.map(s => ({
    id:s.id, number:s.numberLabel, title:s.songName, subject:s.subjectName, language:s.language,
    concept:songsById.get(s.id)?.concept?.en === s.conceptName ? songsById.get(s.id).concept : {en:s.conceptName,zh:s.conceptName},
  }));
  songsById = new Map(catalog.songs.map(s=>[s.id,s]));
  songsCurrent = true;
}
async function initialize() {
  $('reload-catalog').addEventListener('click',() => location.reload());
  try {
    const url = new URL('./catalog.json',import.meta.url);
    url.searchParams.set('v',document.querySelector('[data-catalog-revision]').dataset.catalogRevision);
    const graphUrl = new URL('./graph.js',import.meta.url);
    graphUrl.search = new URL(import.meta.url).search;
    const [data, {createMindMap}] = await Promise.all([json(url),import(graphUrl.href)]);
    catalog = data;
    if (catalog.schema !== 'mapkai-content-overview.v1' || !Array.isArray(catalog.categories) || !Array.isArray(catalog.songs))
      throw new Error('Invalid directory');
    songsById = new Map(catalog.songs.map(s => [s.id,s]));
    indexContent();
    mindMap = createMindMap({svg:$('content-map'),frame:$('map-frame'),language,onActivate:activateNode,onDismiss:closeSelection});
    bindControls();
    const params = new URLSearchParams(location.search);
    const requested = params.get('filter');
    const option = filterOptions().find(([key]) => key === requested);
    renderCounts();
    renderLibraries();
    changeView(option && !option[2] ? requested : 'all',(params.get('q') || '').slice(0,150));
    const story = stories.find(s => s.id === params.get('story'));
    const field = fields.find(f => [f.code,f.slug].includes(params.get('field')));
    if (story) activateNode(storyNode(story));
    else if (field) selectField(field);
    else if (params.get('subject')) selectSubject(params.get('subject'));
    let frame;
    function refresh() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { renderCounts(); renderLibraries(); renderTree(); });
    }
    const initialAddress = location.href;
    await Promise.all([
      json('/music/song-catalog.json').then(refreshSongs).catch(() => { songsCurrent = false; }).finally(refresh),
      json('/api/factory/public-videos').then(payload => {
        videos = videoIndex(payload);
        if (option?.[2] && location.href === initialAddress && !filterOptions().find(([key]) => key === requested)?.[2]) {
          filter = requested;
          resultsOpen = true;
        }
      }).catch(() => { videoFailed = true; }).finally(refresh),
      json('/api/music/videos').then(payload => {
        if (!Array.isArray(payload?.items) || payload.items.some(f => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(f.id || '') ||
          !f.title?.en || !Array.isArray(f.qualities))) throw new Error('Invalid films');
        films = payload.items;
      }).catch(() => { filmFailed = true; }).finally(refresh),
    ]);
  } catch (error) {
    console.error(error);
    $('overview-error').hidden = false;
    $('overview-error').querySelector('span').textContent = t('catalogFailure');
  }
}
initialize();
