import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildQuestionBanks } from './build-question-banks.mjs';
import { adaptQuestionData, readQuestionData } from './question-bank-data.mjs';
import { readCandidate } from './build-question-preview.mjs';
import '../map-progress.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const version = 'v3-2026-12-12';
const dir = join(root, 'question-banks', version);
const candidate = readQuestionData(dir, version);
const asset = readFileSync(join(root, 'public/content/question-banks.js'), 'utf8');
const sandbox = {};
runInNewContext(asset, sandbox, { timeout: 5000 });
const banks = JSON.parse(JSON.stringify(sandbox.MAPKAI_QUESTION_BANKS));

test('the shipped classic script contains both reviewed banks and no editorial records', () => {
  assert.deepEqual(Object.keys(sandbox), ['MAPKAI_QUESTION_BANKS']);
  assert.deepEqual(Object.keys(banks).sort(), ['explore', 'map', 'version']);
  assert.equal(banks.version, version);
  assert.deepEqual(banks, buildQuestionBanks({ check: true }));
  assert.doesNotMatch(asset, /mappingReason|difficultyEstimate|sourceId|changeType|factSources|distractors|answerEvidence/);
  const items = [...banks.map, ...banks.explore];
  const prior = readCandidate();
  const priorIds = new Set([...prior.map, ...prior.explore].map(item => item.id));
  assert.equal(new Set(items.map(item => item.id)).size, 152);
  assert(items.every(item => !priorIds.has(item.id)));
  assert.equal(new Set(items.flatMap(item => item.optionIds)).size, 476);
});

test('all Map answers use the same reviewed option ID in both languages and preserve display order', () => {
  assert.equal(banks.map.length, 132);
  for (const [i, question] of banks.map.entries()) {
    const row = candidate.mapReview.find(item => item.id === question.id);
    assert.deepEqual(question.optionIds, row.optionIds);
    assert.equal(question.answerOptionId, row.answerOptionId);
    assert.equal(question.keepLogicalOrder, row.keepLogicalOrder);
    for (const language of ['zh', 'en']) {
      const localized = question[language];
      assert.deepEqual(localized, candidate.map[i][language]);
      assert.equal(question.optionIds[localized.options.indexOf(localized.answer)], question.answerOptionId);
    }
  }
});

test('Explore keeps all 80 actions keyed by stable ID with matching directions and no scoring', () => {
  assert.equal(banks.explore.length, 20);
  assert.equal(banks.explore.filter(item => item.questionMode === 'knowledge_lens_probe').length, 8);
  for (const [i, question] of banks.explore.entries()) {
    const original = candidate.explore[i];
    assert.equal(question.skipAllowed, true);
    assert.equal(question.answerOptionId, undefined);
    assert.deepEqual(question.optionIds, original.optionIds);
    assert.deepEqual(question.optionProfiles, original.optionProfiles);
    for (const language of ['zh', 'en']) {
      assert.deepEqual(Object.keys(question[language].options), question.optionIds);
      assert.deepEqual(Object.values(question[language].options), original[language].options);
      assert.equal(question[language].answer, undefined);
    }
  }
});

test('reject mixed versions, reused IDs, incorrect bilingual scoring and shifted Explore mappings', () => {
  assert.throws(() => buildQuestionBanks({ input: join(root, 'question-banks/v2-2026-10-03'), check: true }));
  assert.throws(() => readCandidate(dir));
  for (const change of [
    c => { c.map[0].id = '00-q1'; },
    c => { c.mapReview[0].sourceId = '00-q1'; },
    c => { c.mapReview[0].optionIds[1] = c.mapReview[0].optionIds[0]; },
    c => { c.mapReview[0].distractors.pop(); },
    c => { c.mapReview[0].bankVersion = 'v2-2026-10-03'; },
    c => { c.map[0].zh.answer = c.map[0].zh.options.find(option => option !== c.map[0].zh.answer); },
    c => { c.map[1].en.explanation = ''; },
    c => { c.exploreReview[0].mapping[0].actionEn = 'Different action'; },
    c => { c.exploreReview[0].mapping[0].direction = 'unknown'; },
    c => { c.explore[1].skipAllowed = false; },
    c => { c.explore[1].zh.answer = c.explore[1].zh.options[0]; },
    c => { c.explore[2].en.options.reverse(); },
    c => { c.explore[3].optionProfiles[c.explore[3].optionIds[0]].reflectionZh = '其他选项'; },
  ]) {
    const copy = structuredClone(candidate);
    change(copy);
    assert.throws(() => adaptQuestionData(copy, version));
  }
});

test('a same-size edit to any input fails before writing, and --check detects a stale asset', t => {
  const input = mkdtempSync(join(tmpdir(), 'mapkai-bank-test-'));
  t.after(() => rmSync(input, { recursive: true, force: true }));
  const files = ['map-132.json', 'explore-20.json', 'editorial-knowledge.json', 'editorial-explore.json'];
  for (const file of [...files, 'manifest.json']) copyFileSync(join(dir, file), join(input, file));
  const output = join(input, 'content/question-banks.js');
  buildQuestionBanks({ input, output });
  assert.equal(readFileSync(output, 'utf8'), asset);
  for (const file of files) {
    const original = readFileSync(join(dir, file));
    const modified = Buffer.from(original);
    modified[0] ^= 1;
    writeFileSync(join(input, file), modified);
    assert.throws(() => buildQuestionBanks({ input, output }), /differs from the reviewed export/);
    assert.equal(readFileSync(output, 'utf8'), asset);
    writeFileSync(join(input, file), original);
  }
  writeFileSync(output, 'stale');
  assert.throws(() => buildQuestionBanks({ input, output, check: true }), /Stale question asset/);
  assert.equal(readFileSync(output, 'utf8'), 'stale');
});

test('v3 Map progress records a single first attempt and leaves prior rounds untouched', async () => {
  const saved = new Map([['mapkaiMapChallenge:v2:v1', 'legacy'], ['mapkaiMapChallenge:v2:v2-2026-10-03', 'preview']]);
  const prior = new Map(saved);
  const store = () => globalThis.createMapProgressStore({
    questions: banks.map, bankVersion: banks.version, shuffle: ids => ids,
    storage: {
      getPersistedItem: key => saved.get(key) ?? null,
      setItem(key, value) { saved.set(key, value); return true; },
      forgetFallback() {},
    },
    locks: { request: async (_, action) => action() },
  });
  const session = store();
  const first = await session.dispatch();
  assert.equal(first.answered, 0);
  assert.equal(first.token.bankVersion, version);
  const { optionIds, answerOptionId } = first.question;
  const wrong = optionIds.find(id => id !== answerOptionId);
  await session.dispatch({ ...first.token, type: 'answer', optionId: wrong });
  await session.dispatch({ ...first.token, type: 'answer', optionId: answerOptionId });
  const restored = await store().dispatch();
  assert.equal(restored.answered, 1);
  assert.equal(restored.correct, 0);
  assert.equal(restored.selectedIndex, optionIds.indexOf(wrong));
  for (const [key, value] of prior) assert.equal(saved.get(key), value);
});
