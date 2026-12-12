// The v2 preview and v3 release share the browser contract. Their editorial
// records use different schemas, so callers must select the version explicitly.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const productionVersion = 'v3-2026-12-12';
const supported = new Set(['v2-2026-10-03', productionVersion]);
const codes = Array.from({ length: 11 }, (_, i) => String(i).padStart(2, '0'));
const modes = ['knowledge_lens_probe', 'task_preference_probe'];
const sha = data => createHash('sha256').update(data).digest('hex');
const present = value => typeof value === 'string' && value.trim().length > 0;
const unique = (values, size) => Array.isArray(values) && values.length === size &&
  new Set(values).size === size && values.every(present);

export function readQuestionData(dir, version) {
  assert(supported.has(version), 'Unsupported question bank version');
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, version);
  function checked(name) {
    const data = readFileSync(join(dir, name));
    const expected = manifest.files[name];
    assert(expected && data.length === expected.bytes && sha(data) === expected.sha256,
      name + ' differs from the reviewed export');
    return JSON.parse(data);
  }
  return {
    map: checked('map-132.json'), mapReview: checked('editorial-knowledge.json'),
    explore: checked('explore-20.json'), exploreReview: checked('editorial-explore.json'),
  };
}

export function adaptQuestionData({ map, mapReview, explore, exploreReview }, version) {
  assert(supported.has(version), 'Unsupported question bank version');
  const v3 = version === productionVersion;
  assert(unique([...map, ...explore].map(q => q.id), 152), 'Invalid or duplicate question ID');
  function index(rows, count) {
    assert(unique(rows.map(row => row.id), count), 'Missing or duplicate review IDs');
    if (!v3) {
      assert(unique(rows.map(row => row.sourceId), count), 'Missing or duplicate source IDs');
      assert(rows.every(row => row.bankVersion === version), 'Mixed bank versions');
    } else {
      assert(rows.every(row => row.bankVersion === undefined || row.bankVersion === version), 'Mixed bank versions');
    }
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
      present(row.sourceId) && row.sourceId.startsWith(q.subject + '-'), 'Missing review or subject mismatch in ' + q.id);
    const { optionIds, answerOptionId, keepLogicalOrder } = row;
    validate(q, optionIds, 3);
    if (v3) {
      assert(/^\d{2}-v3-q(?:0[1-9]|1[0-2])$/.test(q.id) && row.sourceId === q.id &&
        row.subject === q.subject && row.changeType === 'new', 'Invalid v3 identity in ' + q.id);
      assert.equal(typeof keepLogicalOrder, 'boolean', 'Missing order policy in ' + q.id);
      assert(optionIds.every(id => /^-opt-[123]$/.test(id.slice(q.id.length))), 'Invalid Map option IDs in ' + q.id);
      assert.deepEqual(row.distractors.map(item => item.optionId).sort(),
        optionIds.filter(id => id !== answerOptionId).sort(), 'Invalid distractor mapping in ' + q.id);
    }
    assert(optionIds.includes(answerOptionId), 'Missing answer ID in ' + q.id);
    for (const lang of ['en', 'zh']) {
      const t = q[lang];
      assert(present(t.explanation) && optionIds[t.options.indexOf(t.answer)] === answerOptionId,
        'Invalid answer or explanation in ' + q.id + '/' + lang);
    }
    // Preserve the reviewed order verbatim, including numeric and sequence items.
    const content = ({ question, options, answer, explanation }) => ({ question, options, answer, explanation });
    return { id: q.id, subject: q.subject, optionIds, answerOptionId, keepLogicalOrder, en: content(q.en), zh: content(q.zh) };
  });
  for (const code of codes) assert.equal(mapQuestions.filter(q => q.subject === code).length, 12, 'Coverage ' + code);
  if (!v3) {
    // v2 deliberately reused these v1 IDs. v3 has an independent set of IDs.
    assert.equal(mapQuestions.filter(q => q.keepLogicalOrder).length, 24);
    assert.equal(mapReview.filter(row => row.id === row.sourceId).length, 91);
  }

  const exploreQuestions = explore.map(q => {
    const { id, questionMode, scenarioType, optionIds, optionProfiles, skipAllowed } = q;
    const row = preference.get(id);
    assert(row && skipAllowed === true && modes.includes(questionMode), 'Invalid Explore metadata in ' + id);
    validate(q, optionIds, 4);
    assert.equal(Object.keys(optionProfiles).length, 4);
    const profiles = {};
    if (v3) {
      const pattern = questionMode === modes[0] ? /^lens-v3-00[1-8]$/ : /^task-v3-0(?:0[1-9]|1[0-2])$/;
      assert(pattern.test(id) && row.questionMode === questionMode && present(scenarioType) && row.scenarioType === scenarioType,
        'Invalid v3 Explore identity in ' + id);
      assert(Array.isArray(row.mapping) && row.mapping.length === 4, 'Incomplete Explore mapping in ' + id);
      assert(!('answer' in q.zh || 'answer' in q.en || 'answerOptionId' in q), 'Unexpected Explore score in ' + id);
    }
    for (const [i, choice] of optionIds.entries()) {
      const { subject, lens, reflectionZh, reflectionEn } = optionProfiles[choice] || {};
      assert(codes.includes(subject) && choice.endsWith('-' + subject) && [lens, reflectionZh, reflectionEn].every(present),
        'Invalid profile mapping in ' + choice);
      if (v3) {
        const mapping = row.mapping.find(item => item.optionId === choice);
        assert(reflectionZh.includes(q.zh.options[i].replace(/。$/, '')) && reflectionEn.includes(q.en.options[i]),
          'Mismatched Explore reflection in ' + choice);
        assert(choice === id + '-opt-' + subject && mapping?.direction === subject && present(mapping.mappingReason) &&
          mapping.actionZh === q.zh.options[i] && mapping.actionEn === q.en.options[i],
          'Mismatched bilingual Explore mapping in ' + choice);
      } else {
        assert(present(row.optionMappingReasons[choice]), 'Missing profile reason in ' + choice);
      }
      profiles[choice] = { subject, lens, reflectionZh, reflectionEn };
    }
    assert.equal(new Set(optionIds.map(choice => optionProfiles[choice].subject)).size, 4, 'Duplicate direction in ' + id);
    const content = lang => ({
      question: q[lang].question,
      options: Object.fromEntries(optionIds.map((choice, i) => [choice, q[lang].options[i]])),
    });
    return { id, questionMode, scenarioType, skipAllowed, optionIds, optionProfiles: profiles, en: content('en'), zh: content('zh') };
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
