import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adaptCandidate, previewAssets, readCandidate } from './build-question-preview.mjs';
import { lesson, installPreviewLesson } from './question-lesson-preview.mjs';

const banks = adaptCandidate(readCandidate());
const question = banks.map.find(row => row.id === lesson.questionId);
const storyPath = '/concept-fables/' + lesson.storyId;

test('only an opted-in Map preview offers the prerequisite story and its practice question together', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const source = read('script.js');
  const html = read('index.html');
  for (const map of ['v1','v2']) {
    const preview = previewAssets(source, html, banks, { map, explore: 'v2' });
    assert.equal(preview.js.includes('data-lesson-practice'), map === 'v2');
  }
  assert.equal(lesson.bankVersion, banks.version);
  assert.equal(question.id, '00-q8');
  assert.match(question.zh.explanation, /依赖关系/);
  assert.match(question.en.explanation, /prerequisite/);
});

function trial({ mapped = true, route = storyPath, version = banks.version } = {}) {
  const handlers = {};
  const elements = {};
  const link = { before: item => { elements.reason = item.textContent; } };
  const card = {
    querySelector: key => key.includes(storyPath) && mapped ? link : null,
    append: item => { elements.browse = item; },
  };
  const mirror = { querySelector: () => card };
  const reader = { querySelector(key) {
    return key === '.concept-fable-knowledge-box' ? { after: panel => { elements.panel = panel; } } : null;
  } };
  const document = {
    getElementById: key => key === 'quickMirror' ? mirror : reader,
    createElement() {
      return {
        dataset: {}, addEventListener(key, handler) { handlers[key] = handler; }, querySelector() { return null; },
      };
    },
  };
  installPreviewLesson({
    document, observe() {}, route: () => route, language: () => 'zh', mapping: lesson,
    bank: { ...banks, version }, mirror: key => key === 'B' && mapped ? '整理任务' : null,
    escape: text => text,
  });
  return { link, elements, handlers };
}

test('show the selected action, allow a read mark, practice, review, reveal and return', () => {
  const { link, elements, handlers } = trial();
  assert.equal(link.href, storyPath + '?lang=zh');
  assert.match(elements.reason, /整理任务/);
  assert.match(elements.panel.innerHTML, /不计入地图挑战/);
  assert.match(elements.panel.innerHTML, /返回我的结果/);
  assert.doesNotMatch(elements.panel.innerHTML, /data-map-challenge-answer|data-answer-key/);
  handlers.change({ target: { checked: true, matches: () => true } });
  const click = (key, option) => handlers.click({
    target: { closest: selector => selector === key ? { dataset: { lessonOption: option } } : null },
  });
  click('[data-lesson-option]', question.optionIds[0]);
  assert.match(elements.panel.innerHTML, /data-lesson-read checked/);
  assert.ok(elements.panel.innerHTML.includes(question.zh.explanation));
  click('[data-lesson-reveal]');
  assert.ok(!elements.panel.innerHTML.includes(question.zh.explanation));
  click('[data-lesson-reveal]');
  assert.ok(elements.panel.innerHTML.includes(question.zh.explanation));
  click('[data-lesson-reveal]');
  click('[data-lesson-option]', question.answerOptionId);
  assert.match(elements.panel.innerHTML, /答对了/);
});

test('other directions keep a browse link, unrelated stories and stale versions have no pilot practice', () => {
  const other = trial({ mapped: false, route: '/concept-fables/0011-mastery-learning' });
  assert.equal(other.elements.browse.href, '/categories');
  assert.equal(other.elements.reason, undefined);
  assert.equal(other.elements.panel, undefined);
  assert.equal(trial({ version: 'v1' }).elements.panel, undefined);
});
