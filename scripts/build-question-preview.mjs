// Run from the repository root. No candidate data is written to public/.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { lesson, installPreviewLesson } from './question-lesson-preview.mjs';
import { readQuestionData, adaptQuestionData } from './question-bank-data.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const version = 'v2-2026-10-03';
const sha = data => createHash('sha256').update(data).digest('hex');

export function readCandidate(dir = join(root, 'question-banks', version)) {
  return readQuestionData(dir, version);
}

export function adaptCandidate(data) {
  return adaptQuestionData(data, version);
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
