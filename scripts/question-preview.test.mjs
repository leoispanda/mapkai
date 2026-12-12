import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { readCandidate, adaptCandidate, previewAssets } from './build-question-preview.mjs';
import '../map-progress.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const candidate = readCandidate();
const banks = adaptCandidate(candidate);
const source = read('script.js');
const html = read('index.html');
const oldBank = JSON.parse(runInNewContext(source.slice(
  source.indexOf('const subjectQuestionSeeds ='), source.indexOf('function lensProfile(')
) + '\nJSON.stringify(Object.values(questionBank).flatMap(s => s.questions))'));

test('reviewed export, identifiers, displayed order and bilingual mappings agree for all 152 questions', () => {
  const allIds = new Set([...banks.map, ...banks.explore].flatMap(q => q.optionIds));
  assert.equal(allIds.size, 476);
  assert.equal(banks.map.filter(q => oldBank.some(v1 => v1.id === q.id)).length, 91);
  for (const [i, q] of banks.map.entries()) {
    for (const lang of ['en', 'zh']) {
      assert.deepEqual(q[lang].options, candidate.map[i][lang].options);
      assert.equal(q.optionIds[q[lang].options.indexOf(q[lang].answer)], q.answerOptionId);
    }
  }
  for (const [i, q] of banks.explore.entries()) {
    for (const lang of ['en', 'zh']) {
      assert.deepEqual(Object.keys(q[lang].options), q.optionIds);
      assert.deepEqual(Object.values(q[lang].options), candidate.explore[i][lang].options);
    }
  }
  const positions = banks.explore.flatMap(q => q.optionIds.map((id, i) => [q.optionProfiles[id].subject, i]));
  for (const code of new Set(positions.map(([subject]) => subject))) {
    for (let index = 0; index < 4; index++) {
      const shown = positions.filter(([subject, i]) => subject === code && i === index).length;
      assert.ok(shown === 1 || shown === 2);
    }
  }
});

test('reject incorrect or missing bilingual answers, duplicated IDs, missing profiles and damaged input', () => {
  for (const corrupt of [
    c => { c.map[0].zh.answer = c.map[0].zh.options[2]; },
    c => { c.map[0].en.answer = ''; },
    c => { c.mapReview[0].optionIds[0] = c.mapReview[0].optionIds[1]; },
    c => { c.mapReview.pop(); },
    c => { c.explore[1].id = c.explore[0].id; },
    c => { delete c.explore[0].optionProfiles[c.explore[0].optionIds[0]]; },
    c => { c.explore[1].zh.options.pop(); },
  ]) {
    const data = structuredClone(candidate);
    corrupt(data);
    assert.throws(() => adaptCandidate(data));
  }
});

test('the same longest-option and fixed-position policies run against the actual display order', () => {
  function measure(questions, lang, strip) {
    const scores = [0, 0, 0];
    let longest = 0;
    for (const item of questions) {
      const t = item[lang];
      const index = t.options.indexOf(t.answer);
      scores[index]++;
      const lengths = t.options.map(text => [...(strip ? text.replace(/\s/gu, '') : text)].length);
      longest += Number(index === lengths.indexOf(Math.max(...lengths)));
    }
    return { longest, scores };
  }
  for (const [lang, original, revised] of [['zh', [117,119], [43,42]], ['en', [104,104], [42,44]]]) {
    for (const strip of [false,true]) {
      assert.equal(measure(oldBank, lang, strip).longest, original[Number(strip)]);
      assert.deepEqual(measure(banks.map, lang, strip), { longest: revised[Number(strip)], scores: [51,47,34] });
    }
  }
});

test('a preview can enable each bank independently without changing the shipped v1 bundle', () => {
  assert.ok(source.includes('const questionPreview = null;'));
  assert.ok(!source.includes('lens-v2-001-opt-') && !source.includes('00-v2-q02'));
  for (const map of ['v1','v2']) for (const explore of ['v1','v2']) {
    const built = previewAssets(source, html, banks, { map, explore });
    assert.ok(built.html.includes(built.file));
    assert.ok(!built.html.includes('src="/script.js?'));
    assert.equal(built.js.includes('lens-v2-001-opt-'), explore === 'v2');
    assert.equal(built.js.includes('00-v2-q02'), map === 'v2');
    assert.doesNotMatch(built.js, /optionMappingReasons|writerChecks|revisionReason/);
  }
  assert.throws(() => previewAssets(source, html, banks, { map: 'v3' }));
});

test('switch v1 → v2 → v1 → v2 across shared 00-q1 and replaced 00-q2, including wrong first answer', async () => {
  const saved = new Map();
  const storage = {
    getPersistedItem: key => saved.get(key) ?? null,
    setItem(key, value) { saved.set(key, value); return true; },
    forgetFallback() {},
  };
  const make = v2 => globalThis.createMapProgressStore({
    questions: v2 ? banks.map : oldBank, bankVersion: v2 ? banks.version : 'v1',
    storage, locks: { request: async (_, action) => action() },
    shuffle: ids => ['00-q1', v2 ? '00-v2-q02' : '00-q2', ...ids.filter(id => !['00-q1','00-v2-q02','00-q2'].includes(id))],
  });
  for (const v2 of [false,true]) {
    const store = make(v2);
    const first = await store.dispatch();
    assert.equal(first.question.id, '00-q1');
    assert.equal(first.correct, 0);
    const { optionIds, answerOptionId } = first.question;
    const choice = v2 ? optionIds.find(id => id !== answerOptionId) : answerOptionId;
    const answer = await store.dispatch({ ...first.token, type: 'answer', optionId: choice });
    assert.equal(answer.correct, Number(!v2));
    const retry = await store.dispatch({ ...first.token, type: 'answer', optionId: answerOptionId });
    assert.equal(retry.correct, answer.correct);
    await store.dispatch({ ...answer.token, type: 'next' });
  }
  for (const v2 of [false,true]) {
    const result = await make(v2).dispatch();
    assert.equal(result.answered, 1);
    assert.equal(result.correct, Number(!v2));
    assert.equal(result.question.id, v2 ? '00-v2-q02' : '00-q2');
  }
});
