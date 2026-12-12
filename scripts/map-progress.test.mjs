import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import '../map-progress.js';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const fixture = JSON.parse(read('./fixtures/map-progress.json'));
const source = read('../script.js');
// Evaluate only the shipped v1 question data and its constructor, not the DOM.
const questions = JSON.parse(runInNewContext(source.slice(
  source.indexOf('const subjectQuestionSeeds ='), source.indexOf('function lensProfile(')
) + '\nJSON.stringify(Object.values(questionBank).flatMap(s => s.questions))'));
const legacyKey = fixture.storageKey;
const locks = { request: async (_, action) => action() };
function setup(initial) {
  const values = new Map([['unrelated', 'keep']]);
  if (initial !== undefined) values.set(legacyKey, initial);
  const storage = {
    getPersistedItem: key => values.get(key) ?? null,
    setItem(key, value) { values.set(key, value); return true; },
    removeItem(key) { values.delete(key); return true; },
    forgetFallback() {},
  };
  const open = (bankVersion = 'v1', extra = {}) => globalThis.createMapProgressStore({
    bankVersion, questions, storage, locks, shuffle: list => list.slice().reverse(), ...extra
  });
  return { values, storage, open };
}
const act = (store, previous, type, optionId) => store.dispatch({ ...previous.token, type, optionId });
const choose = (store, previous, correct = true) => act(store, previous, 'answer',
  previous.question.optionIds.find(id => (id === previous.question.answerOptionId) === correct));

for (const item of fixture.cases) test(item.id + ' ' + item.name, async () => {
  const raw = item.rawValue ?? JSON.stringify(item.legacy);
  const { values, storage, open } = setup(raw);
  if (item.inject) {
    const save = storage.setItem;
    storage.setItem = () => { storage.setItem = save; throw new DOMException('Full', 'QuotaExceededError'); };
  }
  const store = open();
  const first = await store.dispatch();
  for (const key of ['answered', 'correct', 'complete', 'remaining']) assert.equal(first[key], item.expected[key], key);
  if (item.id === 'M-02') {
    assert.equal(first.subjects['08'].correct, 1);
    assert.deepEqual(first.subjects['09'].answered, []);
  }
  if (item.id === 'M-04' || item.id === 'M-09') assert.ok(first.legacyIssue);
  if (item.id === 'M-05') assert.deepEqual(first.legacySummary['00'], { answered: 2, correct: 1 });
  if (item.inject) {
    assert.equal(first.persistent, false);
    assert.equal(values.has(store.key), false);
    assert.equal((await store.dispatch()).persistent, true);
  }
  const second = await open().dispatch();
  assert.equal(first.answered, second.answered);
  assert.deepEqual(first.token, second.token);
  assert.equal(values.get(legacyKey), raw);
  assert.equal(values.get('unrelated'), 'keep');
  assert.doesNotMatch(values.get(store.key), /selectedOption|Quality alone|基础数字能力/);
  if (item.id === 'M-10') {
    const v2 = open('v2-2026-10-03');
    const start = await v2.dispatch();
    assert.equal(start.answered, 0);
    assert.equal((await choose(v2, start)).answered, 1);
    assert.equal((await open().dispatch()).answered, 2);
    assert.equal((await open('v2-2026-10-03').dispatch()).answered, 1);
    await act(store, first, 'clear');
    assert.equal(values.has(legacyKey), false);
    assert.equal(values.has(v2.key), false);
    assert.equal((await open().dispatch()).answered, 0);
  }
});

test('one committed question per click, answer and explanation survive reload, no 133rd question', async () => {
  const { open } = setup();
  const s = open();
  let current = await s.dispatch();
  for (let i = 1; i <= 132; i++) {
    assert.equal(current.ordinal, i);
    const answered = await choose(s, current, i % 2 === 0);
    assert.equal(subjectTotal(answered.subjects), i);
    assert.equal(answered.correct, Math.floor(i / 2));
    assert.equal(answered.ordinal, i);
    assert.equal(answered.complete, i === 132);
    assert.equal(answered.question.id, current.question.id);
    assert.equal(answered.selectedIndex >= 0, true);
    if ([1, 66, 132].includes(i)) {
      assert.deepEqual(await open().dispatch(), answered);
      assert.deepEqual(await choose(s, current), answered);
    }
    current = await act(s, answered, 'next');
    if ([1, 65, 66, 131, 132].includes(i)) assert.deepEqual(await open().dispatch(), current);
  }
  assert.equal(current.ordinal, 132);
  assert.equal(current.remaining, 0);
  function subjectTotal(subjects) {
    return Object.values(subjects).reduce((sum, sub) => {
      assert.ok(sub.correct <= sub.answered.length && sub.answered.length <= 12);
      return sum + sub.answered.length;
    }, 0);
  }
});

test('same-origin tabs serialize submissions, reject obsolete callbacks and stale resets', async () => {
  const { open } = setup();
  const a = open(), b = open();
  const first = await a.dispatch();
  const also = await b.dispatch();
  const [wrong, stale] = await Promise.all([choose(a, first, false), choose(b, also)]);
  assert.equal(wrong.correct, 0);
  assert.deepEqual(stale, wrong);
  const next = await act(a, wrong, 'next');
  assert.deepEqual(await choose(b, also), next);
  assert.deepEqual(await act(a, next, 'answer', 'unknown'), next);
  const fresh = await act(a, next, 'restart');
  assert.notEqual(fresh.token.roundId, next.token.roundId);
  assert.deepEqual(await choose(b, next), fresh);
  assert.deepEqual(await act(b, next, 'restart'), fresh);
  assert.equal((await b.dispatch()).answered, 0);
});

test('denied access, then a writable empty store, keeps in-page answers', async () => {
  const { storage, values, open } = setup();
  const read = storage.getPersistedItem;
  storage.getPersistedItem = () => { throw new DOMException('Denied', 'SecurityError'); };
  const s = open();
  const first = await s.dispatch();
  const memory = await choose(s, first);
  assert.equal(memory.answered, 1);
  assert.equal(memory.persistent, false);
  assert.equal(values.has(s.key), false);
  storage.getPersistedItem = read;
  const restored = await s.dispatch();
  assert.equal(restored.correct, 1);
  assert.equal(restored.persistent, true);
  assert.deepEqual(await open().dispatch(), restored);
});

test('retry an unverified write, preserve an unreadable save, clear only learning keys', async () => {
  const { values, storage, open } = setup();
  const save = storage.setItem;
  storage.setItem = () => true;
  const s = open();
  const before = await s.dispatch();
  assert.equal(before.persistent, false);
  storage.setItem = save;
  assert.equal((await choose(s, before)).correct, 1);
  values.set(s.key, '{');
  const damaged = open();
  const temporary = await damaged.dispatch();
  assert.ok(temporary.legacyIssue);
  assert.equal(temporary.persistent, false);
  assert.equal((await choose(damaged, temporary)).correct, 1);
  assert.equal(values.get(s.key), '{');
  await damaged.dispatch({ type: 'clear' });
  assert.equal((await open().dispatch()).answered, 0);
  assert.equal(values.get('unrelated'), 'keep');
});

test('new legacy entries after rollback are merged only in the matching round', async () => {
  const legacy = fixture.cases.find(item => item.id === 'M-10').legacy;
  const before = { history: legacy.history.slice(0, 1) };
  const { values, open } = setup(JSON.stringify(before));
  const s = open();
  assert.equal((await s.dispatch()).correct, 1);
  values.set(legacyKey, JSON.stringify(legacy));
  const merged = await open().dispatch();
  assert.equal(merged.correct, 2);
  assert.equal((await open().dispatch()).correct, 2);
  await act(s, merged, 'restart');
  const changed = JSON.stringify({ history: legacy.history.slice(1) });
  values.set(legacyKey, changed);
  const restarted = await open().dispatch();
  assert.equal(restarted.answered, 0);
  assert.equal(restarted.legacyIssue, true);
  assert.equal(values.get(legacyKey), changed);
});

test('stored version mismatch never scores, even when the question ids match', async () => {
  const { values, open } = setup();
  const v1 = open(), v2 = open('v2-2026-10-03');
  await choose(v1, await v1.dispatch());
  values.set(v2.key, values.get(v1.key));
  const different = await v2.dispatch();
  assert.equal(different.answered, 0);
  assert.equal(different.persistent, false);
  assert.equal(values.get(v2.key), values.get(v1.key));
});

test('the review list contains only answered questions and never affects stored attempts', async () => {
  const { open, values } = setup();
  const store = open();
  const first = await store.dispatch();
  assert.equal(first.reviewQuestions.length, 0);
  const wrong = await choose(store, first, false);
  assert.deepEqual(wrong.reviewQuestions.map(q => q.id), [first.question.id]);
  const stored = values.get(store.key);
  await act(store, wrong, 'review', first.question.answerOptionId);
  assert.equal(values.get(store.key), stored);
  assert.equal((await open().dispatch()).correct, 0);
});
