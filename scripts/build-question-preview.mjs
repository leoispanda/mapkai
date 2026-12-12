// Run from the repository root. No candidate data is written to public/.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { lesson, installPreviewLesson } from './question-lesson-preview.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const version = 'v2-2026-10-03';
const codes = Array.from({ length: 11 }, (_, i) => String(i).padStart(2, '0'));
const modes = ['knowledge_lens_probe', 'task_preference_probe'];
const sha = data => createHash('sha256').update(data).digest('hex');
const present = value => typeof value === 'string' && value.trim().length > 0;
const unique = (values, size) => Array.isArray(values) && values.length === size &&
  new Set(values).size === size && values.every(present);

export function readCandidate(dir = join(root, 'question-banks', version)) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, version);
  function checked(name) {
    const data = readFileSync(join(dir, name));
    assert.equal(sha(data), manifest.files[name].sha256, name + ' differs from the reviewed export');
    return JSON.parse(data);
  }
  return {
    map: checked('map-132.json'), mapReview: checked('editorial-knowledge.json'),
    explore: checked('explore-20.json'), exploreReview: checked('editorial-explore.json'),
  };
}

export function adaptCandidate({ map, mapReview, explore, exploreReview }) {
  assert(unique([...map, ...explore].map(q => q.id), 152), 'Invalid or duplicate question ID');
  function index(rows, count) {
    assert(unique(rows.map(row => row.id), count), 'Missing or duplicate review IDs');
    assert(unique(rows.map(row => row.sourceId), count), 'Missing or duplicate source IDs');
    assert(rows.every(row => row.bankVersion === version), 'Mixed bank versions');
    return new Map(rows.map(row => [row.id, row]));
  }
  const knowledge = index(mapReview, 132);
  const preference = index(exploreReview, 20);
  const ids = new Set();
  function validate(q, optionIds, count) {
    assert(unique(optionIds, count), 'Invalid option IDs in ' + q.id);
    for (const id of optionIds) {
      assert(id.startsWith(q.id + '-') && /^[a-z0-9-]+$/.test(id) && !ids.has(id), 'Invalid or duplicate option ' + id);
      ids.add(id);
    }
    for (const lang of ['en', 'zh']) {
      assert(present(q[lang].question) && unique(q[lang].options, count), 'Invalid ' + lang + ' content in ' + q.id);
    }
  }

  const mapQuestions = map.map(q => {
    const row = knowledge.get(q.id);
    assert(row && codes.includes(q.subject) && q.id.startsWith(q.subject + '-') &&
      row.sourceId.startsWith(q.subject + '-'), 'Missing review or subject mismatch in ' + q.id);
    const { optionIds, answerOptionId, keepLogicalOrder } = row;
    validate(q, optionIds, 3);
    assert(optionIds.includes(answerOptionId), 'Missing answer ID in ' + q.id);
    for (const lang of ['en', 'zh']) {
      const t = q[lang];
      assert(present(t.explanation) && optionIds[t.options.indexOf(t.answer)] === answerOptionId,
        'Invalid answer or explanation in ' + q.id + '/' + lang);
    }
    // Preserve the reviewed order verbatim, including numeric and sequence items.
    return { id: q.id, subject: q.subject, optionIds, answerOptionId, keepLogicalOrder, en: q.en, zh: q.zh };
  });
  for (const code of codes) assert.equal(mapQuestions.filter(q => q.subject === code).length, 12, 'Coverage ' + code);
  assert.equal(mapQuestions.filter(q => q.keepLogicalOrder).length, 24);
  assert.equal(mapReview.filter(row => row.id === row.sourceId).length, 91);

  const exploreQuestions = explore.map(q => {
    const { id, questionMode, scenarioType, optionIds, optionProfiles, skipAllowed } = q;
    const row = preference.get(id);
    assert(row && skipAllowed === true && modes.includes(questionMode), 'Invalid Explore metadata in ' + id);
    validate(q, optionIds, 4);
    assert.equal(Object.keys(optionProfiles).length, 4);
    for (const choice of optionIds) {
      const profile = optionProfiles[choice];
      assert(profile && codes.includes(profile.subject) && choice.endsWith('-' + profile.subject) &&
        present(row.optionMappingReasons[choice]), 'Invalid profile mapping in ' + choice);
    }
    assert.equal(new Set(optionIds.map(choice => optionProfiles[choice].subject)).size, 4, 'Duplicate direction in ' + id);
    const content = lang => ({
      question: q[lang].question,
      options: Object.fromEntries(optionIds.map((choice, i) => [choice, q[lang].options[i]])),
    });
    return { id, questionMode, scenarioType, skipAllowed, optionIds, optionProfiles, en: content('en'), zh: content('zh') };
  });
  for (const [i, mode] of modes.entries()) {
    const group = exploreQuestions.filter(q => q.questionMode === mode);
    assert.equal(group.length, i === 0 ? 8 : 12);
    for (const code of codes) {
      const opportunities = group.filter(q => q.optionIds.some(id => q.optionProfiles[id].subject === code)).length;
      assert((i === 0 ? [2, 3] : [4, 5]).includes(opportunities), mode + ' coverage ' + code);
    }
  }
  assert.equal(ids.size, 476);
  return { version, map: mapQuestions, explore: exploreQuestions };
}

export function previewAssets(source, html, banks, { map = 'v1', explore = 'v1' } = {}) {
  for (const choice of [map, explore]) assert(['v1', 'v2'].includes(choice), 'Use v1 or v2');
  const selected = { version };
  if (map === 'v2') selected.map = banks.map;
  if (explore === 'v2') selected.explore = banks.explore;
  const marker = 'const questionPreview = null;';
  assert.equal(source.split(marker).length, 2, 'Missing or duplicate preview marker');
  // Bundle configuration and questions with the app so a network error cannot
  // silently start v1 or write a v1 answer to a preview round.
  const practice = map === 'v2' ? `
    (${installPreviewLesson.toString()})({
      document, mapping: ${JSON.stringify(lesson)}, bank: questionPreview,
      language: () => currentLanguage, escape: escapeHtml,
      route: () => normalizeRoute(window.location.pathname),
      observe: (root, paint) => new MutationObserver(paint).observe(root, { childList: true }),
      mirror(direction) {
        if (quickMirrorState.mode !== 'result') return null;
        const i = quickMirrorState.answers.indexOf(direction);
        return quickMirrorQuestions[i]?.[currentLanguage]?.options[direction];
      },
    });
  ` : '';
  const js = source.replace(marker, () => 'const questionPreview = ' + JSON.stringify(selected) + ';') +
    '\n' + practice + '\ndocument.getElementById("preview-loading")?.remove();\n';
  const file = 'question-preview-' + sha(js).slice(0, 16) + '.js';
  const text = '试答预览 · Preview · Map ' + map + ' · Explore ' + explore + ' · ' + version;
  const banner = '<aside style="padding:8px;text-align:center">' + text +
    '<span id="preview-loading"> · 正在载入，若未出现题目请刷新。 Loading. Reload if questions do not appear.</span></aside>';
  const page = html.replace(/<body\b[^>]*>/, match => match + banner)
    .replace(/src="\/script\.js(?:\?[^"]*)?"/, 'src="/' + file + '"');
  assert(page.includes('id="preview-loading"') && page.includes(file), 'Preview HTML entry missing');
  return { js, html: page, file };
}

export function buildPreview(options) {
  const banks = adaptCandidate(readCandidate());
  const base = join(root, 'public');
  const read = name => readFileSync(join(base, name), 'utf8');
  const preview = previewAssets(read('script.js'), read('index.html'), banks, options);
  if (options.check) return;
  // A fresh temporary directory keeps both production and the last usable
  // preview intact, even when building or validation fails.
  const out = mkdtempSync(join(tmpdir(), 'mapkai-question-preview-'));
  const scripts = [...preview.html.matchAll(/(?:src|href)="\/([\w./-]+\.(?:js|css))(?:\?[^"]*)?"/g)]
    .map(match => match[1]).filter(file => file !== preview.file);
  if (scripts.includes('content/field-fables-index.js')) scripts.push('content/field-fable-bodies');
  for (const file of new Set([...scripts, 'assets', 'map3d.js', 'map3d-flora.js', 'map3d-terrain.js'])) {
    cpSync(join(base, file), join(out, file), { recursive: true });
  }
  writeFileSync(join(out, preview.file), preview.js);
  for (const route of ['', 'explore', 'map-challenge', 'map', 'categories', 'categories/00', 'concept-fables/' + lesson.storyId]) {
    mkdirSync(join(out, route), { recursive: true });
    writeFileSync(join(out, route, 'index.html'), preview.html);
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    map: { type: 'string', default: 'v1' }, explore: { type: 'string', default: 'v1' }, check: { type: 'boolean' },
  } });
  const dir = buildPreview(values);
  console.log(version, 'validated 132 Map questions, 20 Explore questions and 476 options');
  if (dir) {
    console.log('Map ' + values.map + ', Explore ' + values.explore);
    console.log('python3 -m http.server 3081 --bind 127.0.0.1 --directory ' + JSON.stringify(dir));
    console.log('http://127.0.0.1:3081/map-challenge/?lang=zh');
    console.log('http://127.0.0.1:3081/explore/?lang=en');
  }
}
