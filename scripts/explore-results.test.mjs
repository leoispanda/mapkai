import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const read = name => {
  const match = source.match(new RegExp('^function ' + name + '\\([^\\n]*\\n[\\s\\S]*?^}', 'm'));
  assert.ok(match, name);
  return match[0];
};
const context = vm.createContext({});
const quickData = source.slice(source.indexOf('const quickMirrorQuestions ='), source.indexOf('let quickMirrorState ='));
vm.runInContext(quickData + '\n' + [
  'const currentLanguage = "en", quickMirrorState = { answers: [] };',
  'function getLensSubjectCode(profile) { return profile.subject.slice(0, 2); }',
  read('getQuickMirrorResult'), read('summarizeExploreChoices'),
].join('\n'), context);
const plain = value => JSON.parse(JSON.stringify(value));

test('3-question feedback keeps every tied choice across the 64 possible combinations', () => {
  let ties = 0;
  for (const a of 'ABCD') for (const b of 'ABCD') for (const c of 'ABCD') {
    context.answers = [a,b,c];
    const result = plain(vm.runInContext('quickMirrorState.answers = answers; getQuickMirrorResult()',context));
    const unique = [...new Set(context.answers)];
    assert.equal(result.choices.length, 3);
    if (unique.length === 3) {
      ties += 1;
      assert.deepEqual(result.topKeys, unique.sort());
    } else {
      assert.equal(result.topKeys.length, 1);
      assert.ok(context.answers.filter(key => key === result.topKeys[0]).length >= 2);
    }
  }
  assert.equal(ties,24);
});

test('Explore reports distinct opportunities by mode, skipped and not covered', () => {
  const profile = subject => ({ subject });
  const question = (id, mode, profiles) => ({
    id, questionMode: mode,
    optionProfiles: Object.fromEntries(profiles.map((code, index) => ['ABCD'[index], profile(code)])),
  });
  const lens = 'knowledge_lens_probe', task = 'task_preference_probe';
  context.questions = [
    question('one', lens, ['04','04','06']),
    question('two', lens, ['04','06']),
    question('three', lens, ['04','02']),
    question('four', task, ['06','02']),
  ];
  context.subjectCodes = ['00','02','04','06'];
  context.history = ['A','B',null,null].map((selectedKey, i) => ({question:context.questions[i], selectedKey}));
  const [investigations,tasks] = plain(vm.runInContext('summarizeExploreChoices(questions, history, subjectCodes)', context));
  assert.deepEqual(investigations.rows.find(row=>row.code==='04'), {code:'04', offered:3, answered:2, selected:1});
  assert.deepEqual(investigations.rows.find(row=>row.code==='02'), {code:'02', offered:1, answered:0, selected:0});
  assert.deepEqual(investigations.rows.find(row=>row.code==='00'), {code:'00', offered:0, answered:0, selected:0});
  assert.equal(investigations.answered,2);
  assert.equal(investigations.skipped,1);
  assert.equal(tasks.answered,0);
  assert.equal(tasks.skipped,1);
  assert.equal(tasks.example,null);
});

test('Explore prompt uses the same counts as the UI and gives a concrete next step', () => {
  const prompt = read('buildKnowledgeLensPrompt');
  assert.match(prompt, /exploreChoiceLabel\(row\)/);
  assert.match(prompt, /explorePromptRequest/);
  assert.doesNotMatch(prompt, /blind spot|盲区|ranked/i);
  assert.match(read('renderExploreChoices'), /exploreChoiceLabel\(row\)/);
});

test('the public click dispatcher handles both skips and option selections', () => {
  assert.match(source, /closest\("\[data-explore-question\], \[data-start-new-round\]"\)/);
  assert.match(read('renderChallenge'), /data-explore-question=.*?data-explore-skip/);
});
