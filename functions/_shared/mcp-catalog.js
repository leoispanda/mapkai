import data from './mcp-data.js';

export class CatalogInputError extends TypeError {}

const origin = 'https://www.mapkai.com';
const storyId = /^\d{4}-[a-z0-9-]{1,90}$/;
const unavailable = () => new Error('Public learning material temporarily unavailable.');
const indexes = new WeakMap();

// Only fetch the deployed public assets. Parse the generated browser assignments
// as data, and reject HTML (Pages may return the home page for a missing asset).
async function loadAsset(assets, path, variable) {
  try {
    const response = await assets.fetch(new Request(origin + '/content/' + path));
    if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) throw unavailable();
    if (!variable) return await response.json();
    const source = await response.text();
    const prefix = 'globalThis.' + variable + ' = ';
    const start = source.indexOf(prefix);
    if (start === -1) throw unavailable();
    return JSON.parse(source.slice(start + prefix.length).trimEnd().replace(/;$/, ''));
  } catch {
    throw unavailable();
  }
}

// Cache only completed, parsed values for the same deployment's ASSETS binding.
// Never share pending I/O or a response body across requests.
async function loadIndex(assets, kind) {
  const cached = indexes.get(assets) || {};
  if (cached[kind]) return cached[kind];
  if (kind === 'stories') {
    const rows = await loadAsset(assets, 'field-fables-index.js', 'MAPKAI_FIELD_CONCEPT_FABLES');
    if (!Array.isArray(rows)) throw unavailable();
    cached.stories = rows.filter(row => row.status === 'approved' && storyId.test(row.id)
      && /^[a-f0-9]{16}$/.test(row.bodyRevision) && Object.hasOwn(data.fields, row.fieldCode));
  } else {
    const bank = await loadAsset(assets, 'question-banks.js', 'MAPKAI_QUESTION_BANKS');
    if (!Array.isArray(bank.map)) throw unavailable();
    cached.questions = bank.map;
  }
  if (!cached[kind].length) throw unavailable();
  indexes.set(assets, cached);
  return cached[kind];
}

function checkCode(code, table) {
  if (code !== undefined && (typeof code !== 'string' || !Object.hasOwn(table, code))) {
    throw new CatalogInputError('Unknown code. Use explore_subjects to find valid codes.');
  }
}

function subjects(lang, categoryCode) {
  checkCode(categoryCode, data.categories);
  const fields = categoryCode !== undefined;
  const rows = Object.keys(fields ? data.fields : data.categories).sort()
    .filter(code => !fields || code.startsWith(categoryCode))
    .map(code => ({
      code, name: (fields ? data.fields : data.categories)[code][lang],
      url: `${origin}/${fields ? 'fields' : 'categories'}/${code}?lang=${lang}`,
    }));
  return fields ? { lang, categoryCode, fields: rows } : { lang, categories: rows };
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function rank(row, query) {
  const terms = [row.id, row.conceptName, row.conceptNameZh].map(normalize);
  if (row.id === '0412-diversification') {
    terms.push('风险分散', '分散风险', '风险分散化', 'risk diversification', 'diversifying risk');
  }
  const titles = [row.title, row.titleZh].map(normalize);
  if (terms.includes(query)) return 100;
  if (titles.includes(query)) return 90;
  if (terms.some(t => t.includes(query) || (t.length >= 3 && query.includes(t)))) return 80;
  if (titles.some(t => t.includes(query))) return 70;
  const field = data.fields[row.fieldCode];
  const category = data.categories[row.categoryCode];
  const labels = normalize([row.fieldCode, field.en, field.zh, category.en, category.zh].join(' '));
  if (labels.includes(query)) return 60;
  const text = [...terms, ...titles, labels, normalize(row.summary), normalize(row.summaryZh)].join(' ');
  return query.split(' ').every(word => text.includes(word)) ? 40 : 0;
}

const storyUrl = (id, lang) => `${origin}/concept-fables/${id}?lang=${lang}`;

async function search(assets, { query, fieldCode, limit = 5 }, lang, suffix) {
  checkCode(fieldCode, data.fields);
  if (typeof query !== 'string' || query.length > 120 || !normalize(query)) {
    throw new CatalogInputError('Provide a topic or story title (1–120 characters).');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 8) throw new CatalogInputError('Limit must be 1–8.');
  const key = normalize(query);
  const rows = await loadIndex(assets, 'stories');
  const results = rows.filter(row => !fieldCode || row.fieldCode === fieldCode)
    .map(row => ({ row, score: rank(row, key) })).filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score).slice(0, limit)
    .map(({ row }) => ({
      id: row.id, fieldCode: row.fieldCode, title: row['title' + suffix],
      concept: row['conceptName' + suffix], summary: row['summary' + suffix], url: storyUrl(row.id, lang),
    }));
  return { lang, results };
}

async function mapQuestion(assets, subject, lang) {
  checkCode(subject, data.categories);
  const bank = await loadIndex(assets, 'questions');
  const choices = subject ? bank.filter(q => q.subject === subject) : bank;
  if (!choices.length) throw unavailable();
  const item = choices[Math.floor(Math.random() * choices.length)];
  const { question, options } = item[lang];
  return {
    lang, kind: 'map', id: item.id, subject: item.subject, question, options: [...options],
    url: `${origin}/map?subject=${item.subject}&lang=${lang}`,
  };
}

export async function runTool(name, args, env) {
  const { lang = 'en', id, part = 'full' } = args;
  if (!['zh', 'en'].includes(lang)) throw new CatalogInputError('Choose zh or en.');
  const suffix = lang === 'zh' ? 'Zh' : '';
  if (name === 'explore_subjects') return subjects(lang, args.categoryCode);
  if (name === 'search_knowledge') return search(env.ASSETS, args, lang, suffix);
  if (name === 'get_question') {
    if (id === undefined) return mapQuestion(env.ASSETS, args.subject, lang);
    if (args.subject !== undefined) throw new CatalogInputError('Choose a story id or a subject.');
  } else if (!['get_story', 'get_concept', 'get_music'].includes(name)) {
    throw new CatalogInputError('Unknown tool.');
  }
  if (!['full', 'opening', 'ending'].includes(part)) throw new CatalogInputError('Choose full, opening or ending.');
  if (typeof id !== 'string' || !storyId.test(id)) throw new CatalogInputError('Use a story id from search_knowledge.');
  const rows = await loadIndex(env.ASSETS, 'stories');
  const row = rows.find(item => item.id === id);
  if (!row) throw new CatalogInputError('Story not found. Use search_knowledge for its id.');
  const url = storyUrl(id, lang);
  if (name === 'get_music') {
    const songs = (data.music[id] || []).map(({ id: track, title }) => ({
      id: track, title, url: `${origin}/share/song/${track}?lang=${lang}`,
    }));
    return { lang, id, songs, url };
  }

  const path = `field-fable-bodies/${row.id}.json?v=${row.bodyRevision}`;
  const { bodyRevision, article } = await loadAsset(env.ASSETS, path);
  if (bodyRevision !== row.bodyRevision || article?.id !== id || article.status !== 'approved') throw unavailable();
  const title = article['title' + suffix];
  if (name === 'get_story') {
    const story = article['storyParagraphs' + suffix];
    // Both translations of Two Vests pause at the phone ringing.
    const cut = id === '0412-diversification' ? 7 : Math.ceil(story.length / 3);
    const paragraphs = part === 'opening' ? story.slice(0, cut) : part === 'ending' ? story.slice(cut) : story;
    return { lang, id, title, part, paragraphs, url };
  }
  const lesson = article['module' + suffix];
  if (name === 'get_question') {
    return { lang, kind: 'reflection', id, subject: row.categoryCode, question: lesson.reflection, url };
  }
  return {
    lang, id, title, concept: article['conceptName' + suffix], explanation: article['explanation' + suffix],
    steps: lesson.diagramSteps.map((step, i) => ({ step, detail: lesson.diagramStepNotes[i] })),
    boundary: lesson.boundary,
    references: article['references' + suffix].map(({ citation, url }) => ({ citation, url })),
    url,
  };
}
