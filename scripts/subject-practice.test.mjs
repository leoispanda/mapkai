import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import '../subject-practice.js';

const practice = globalThis.MapKAISubjectPractice;
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('practice presets reference the approved subjects, stories and framework cards', () => {
  const frameworks = read('toolbox/frameworks/data.js');
  for (const preset of practice.presets) {
    const body = JSON.parse(read('public/content/field-fable-bodies/' + preset.story + '.json'));
    assert.equal(body.article.fieldCode, preset.field);
    assert.equal(body.article.status, 'approved');
    assert.ok(frameworks.includes(`id: '${preset.framework}'`));
    for (const lang of ['en', 'zh']) {
      for (const tool of ['pdc', 'speaking']) {
        const draft = practice.fromHash('#practice=' + preset.story, tool, lang);
        assert.ok(draft.trim().length > 8 && draft.length <= 1200);
      }
    }
  }
  assert.equal(read('public/subject-practice.js'), read('subject-practice.js'));
});

test('only the exact public preset can supply a draft', () => {
  const hash = '#practice=0411-accrual-accounting';
  assert.match(practice.fromHash(hash, 'speaking', 'en'), /accrual accounting/);
  assert.match(practice.fromHash(hash, 'speaking', 'zh'), /权责发生制/);
  for (const input of ['', '#practice=0411-tampered', hash + '&text=append', hash.replace('=', '%3D')]) {
    assert.equal(practice.fromHash(input, 'pdc', 'en'), '');
  }
  assert.equal(practice.fromHash(hash, 'constructor', 'en'), '');
});
