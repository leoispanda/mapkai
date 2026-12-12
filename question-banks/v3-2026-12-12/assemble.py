#!/usr/bin/env python3
"""Build a standalone candidate bank from the reviewed bilingual author files."""
from collections import Counter
import hashlib
import itertools
import json
import math
from pathlib import Path
import random
import re
import sys
import unicodedata

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parents[1]
VERSION = 'v3-2026-12-12'
CODES = [f'{code:02d}' for code in range(11)]
DIRECTIONS = dict(zip(CODES, [
    ('综合判断', 'General Thinking'), ('学习与成长', 'Learning & Growth'),
    ('人文与表达', 'Meaning & Expression'), ('社会与关系', 'Society & Relationships'),
    ('商务与管理', 'Business & Management'), ('证据与规律', 'Evidence & Patterns'),
    ('数字系统与 AI', 'Digital Systems & AI'), ('工程与系统', 'Engineering & Systems'),
    ('自然系统与可持续', 'Natural Systems & Sustainability'), ('健康与恢复', 'Health & Recovery'),
    ('服务与体验', 'Services & Experience'),
]))
FIELDS = dict(zip(CODES, [
    '通用课程与资格', '教育', '艺术与人文', '社会科学、新闻与信息', '商业、管理与法律',
    '自然科学、数学与统计', '信息与通信技术', '工程、制造与建筑', '农业、林业、渔业与兽医', '健康与福利', '服务',
]))
MODES = {'I': 'knowledge_lens_probe', 'T': 'task_preference_probe'}


def save_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def hash_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def normalize(value):
    return ''.join(char.casefold() for char in unicodedata.normalize('NFKC', value) if char.isalnum())


def normalize_option(value):
    # Punctuation can carry meaning, for example "../" in a relative path.
    return ' '.join(unicodedata.normalize('NFKC', value).casefold().split())


def length(value):
    return len(''.join(value.split()))


def read_explore():
    data = (ROOT / 'authoring/explore.txt').read_text().strip().split('\n\n')
    rows = []
    for block in data:
        header, *options = [line.split('|') for line in block.splitlines() if line.strip()]
        index, scenario, zh, en = header
        assert len(options) == 4 and len({option[0] for option in options}) == 4, index
        assert all(len(option) == 5 and option[0] in CODES and all(option) for option in options), index
        rows.append((index, scenario, zh, en, options))
    assert Counter(row[0][0] for row in rows) == {'I': 8, 'T': 12}
    assert len({row[1] for row in rows}) == 20
    return rows


def explore_layout(rows):
    # Preserve the pairing of the option, its bilingual text and its direction
    # while distributing directions across positions in each of the two modes.
    rng = random.Random(2026121201)
    directions = [[CODES.index(opt[0]) for opt in row[-1]] for row in rows]
    perms = list(itertools.permutations(range(4)))

    def loss(group, pooled):
        score = 0
        for mode, counts in enumerate(group):
            for positions in counts:
                if mode == 0:
                    score += 12 * sum(max(0, n - 1) ** 2 for n in positions)
                else:
                    score += 12 * sum(1 if n == 0 else max(0, n - 2) ** 2 for n in positions)
        return score + sum(max(0, n - 2) ** 2 for positions in pooled for n in positions)

    for _ in range(80):
        layout = [list(rng.choice(perms)) for _ in rows]
        counts = [[[0] * 4 for _ in CODES] for _ in range(2)]
        pooled = [[0] * 4 for _ in CODES]
        for i, order in enumerate(layout):
            for position, alternative in enumerate(order):
                code = directions[i][alternative]
                counts[i >= 8][code][position] += 1
                pooled[code][position] += 1
        score = loss(counts, pooled)
        for t in range(5500):
            if score == 0:
                return layout
            row = rng.randrange(20)
            p, q = rng.sample(range(4), 2)
            a, b = [directions[row][layout[row][i]] for i in (p, q)]
            for matrix in (counts[row >= 8], pooled):
                matrix[a][p] -= 1
                matrix[b][q] -= 1
                matrix[a][q] += 1
                matrix[b][p] += 1
            candidate = loss(counts, pooled)
            temperature = 6 * (1 - t / 5500) ** 2 + 0.06
            if candidate <= score or rng.random() < math.exp((score - candidate) / temperature):
                score = candidate
                layout[row][p], layout[row][q] = layout[row][q], layout[row][p]
            else:
                for matrix in (counts[row >= 8], pooled):
                    matrix[a][p] += 1
                    matrix[b][q] += 1
                    matrix[a][q] -= 1
                    matrix[b][p] -= 1
    raise AssertionError('Could not distribute Explore positions without repeated cues')


def make_explore():
    rows = read_explore()
    runtime, editorial = [], []
    for (number, scenario, zh, en, options), order in zip(rows, explore_layout(rows)):
        prefix = 'lens' if number.startswith('I') else 'task'
        item_id = f'{prefix}-v3-{int(number[1:]):03d}'
        option_ids = [f'{item_id}-opt-{options[i][0]}' for i in order]
        mode = MODES[number[0]]
        runtime.append({
            'id': item_id, 'questionMode': mode, 'scenarioType': scenario, 'optionIds': option_ids, 'skipAllowed': True,
            'zh': {'question': zh, 'options': [options[i][2] for i in order]},
            'en': {'question': en, 'options': [options[i][3] for i in order]},
            'optionProfiles': {
                oid: {'subject': options[i][0], 'lens': options[i][1],
                      'reflectionZh': '本轮你选择了「' + options[i][2].rstrip('。') + '」。',
                      'reflectionEn': 'Your choice this round was “' + options[i][3].rstrip('.') + '.”'}
                for oid, i in zip(option_ids, order)
            },
        })
        editorial.append({
            'id': item_id, 'questionMode': mode, 'scenarioType': scenario,
            'choiceCondition': '四条调查线索均可获得，选想先看的线索。' if prefix == 'lens'
                               else '同一阶段的小任务，用时与支持相近，可并行，选愿意负责的工作。',
            'mapping': [{'optionId': oid, 'direction': options[i][0], 'actionZh': options[i][2],
                         'actionEn': options[i][3], 'mappingReason': options[i][4]} for oid, i in zip(option_ids, order)],
            'status': 'editorial candidate / awaiting human tryout',
        })
    return runtime, editorial


def map_orders(rows, code):
    rng = random.Random(20261212 + int(code))
    for _ in range(1000):
        wanted = [4, 4, 4]
        for row in rows:
            if row['keepLogicalOrder']:
                wanted[row['answerIndex']] -= 1
        if min(wanted) < 0:
            raise AssertionError(f'Natural order uses an answer position more than four times for {code}')
        remaining = list(itertools.chain.from_iterable([i] * n for i, n in enumerate(wanted)))
        rng.shuffle(remaining)
        iterator = iter(remaining)
        correct_positions = [row['answerIndex'] if row['keepLogicalOrder'] else next(iterator) for row in rows]
        if any(len(set(correct_positions[i:i+4])) == 1 for i in range(9)):
            continue
        if any(correct_positions[i:i+3] == correct_positions[i+3:i+6] == correct_positions[i+6:i+9] for i in range(4)):
            continue
        orders = []
        for row, position in zip(rows, correct_positions):
            if row['keepLogicalOrder']:
                orders.append(list(range(3)))
                continue
            answer = row['answerIndex']
            others = [i for i in range(3) if i != answer]
            rng.shuffle(others)
            others.insert(position, answer)
            orders.append(others)
        return orders
    raise AssertionError('Could not arrange Map answer positions for ' + code)


def make_map():
    rows = []
    for path in sorted((ROOT / 'authoring').glob('map-*.json')):
        rows.extend(json.loads(path.read_text()))
    assert Counter(row['subject'] for row in rows) == {code: 12 for code in CODES}, 'Expected 12 Map items in each subject'
    runtime, editorial = [], []
    for code in CODES:
        group = [row for row in rows if row['subject'] == code]
        for number, (row, order) in enumerate(zip(group, map_orders(group, code)), 1):
            item_id = f'{code}-v3-q{number:02d}'
            answer = row['answerIndex']
            option_ids = [f'{item_id}-opt-{i+1}' for i in order]
            item = {'id': item_id, 'subject': code}
            for lang in ('zh', 'en'):
                edition = row[lang]
                opts = edition['options']
                assert len(opts) == len({normalize_option(option) for option in opts}) == 3, (item_id, lang)
                assert edition['question'].strip() and edition['explanation'].strip(), (item_id, lang)
                assert not any('Powered by MapKAI' in text for text in [edition['question'], edition['explanation'], *opts])
                item[lang] = {'question': edition['question'], 'options': [opts[i] for i in order],
                              'answer': opts[answer], 'explanation': edition['explanation']}
            assert len(row['distractorReasons']) == 3 and not row['distractorReasons'][answer], item_id
            assert row['difficultyEstimate'] in {'easy', 'medium', 'hard'}, item_id
            runtime.append(item)
            editorial.append({
                'id': item_id, 'sourceId': item_id, 'changeType': 'new',
                **{k: row[k] for k in ('subject', 'concept', 'objective', 'cognitiveOperation', 'context',
                                      'difficultyEstimate', 'difficultyReason', 'keepLogicalOrder')},
                'domainRationale': row.get('domainRationale') or f"{FIELDS[code]} · 用「{row['concept']}」完成「{row['objective']}」。",
                'optionIds': option_ids, 'answerOptionId': f'{item_id}-opt-{answer+1}',
                'answerEvidence': row.get('answerEvidence') or row['zh']['explanation'],
                'distractors': [{'optionId': f'{item_id}-opt-{i+1}', 'error': reason}
                                for i, reason in enumerate(row['distractorReasons']) if i != answer and reason],
                'comparisonNote': row.get('comparisonNote') or '此任务在 v3 使用独立候选题号。旧题与具体比对以本批编辑与查重记录为准。',
                'factSources': row.get('factSources', []), 'status': 'editorial candidate / awaiting human tryout'
            })
            assert len(editorial[-1]['distractors']) == 2, item_id
    return runtime, editorial


def mechanics(items, lang):
    counts = Counter()
    longest_ids = []
    conspicuous = []
    answer_positions = Counter()
    for item in items:
        entry = item[lang]
        opts = entry['options']
        position = opts.index(entry['answer'])
        answer_positions['ABC'[position]] += 1
        lengths = [length(option) for option in opts]
        hi, lo = max(lengths), min(lengths)
        counts['chooseLongest'] += lengths.index(hi) == position
        counts['chooseShortest'] += lengths.index(lo) == position
        counts['longestTie'] += lengths.count(hi) > 1
        counts['shortestTie'] += lengths.count(lo) > 1
        if lengths[position] == hi and lengths.count(hi) == 1:
            longest_ids.append(item['id'])
            gap = hi - sorted(lengths)[-2]
            if gap >= 3 and gap / max(1, sorted(lengths)[-2]) >= 0.22:
                conspicuous.append({'id': item['id'], 'lengths': lengths, 'gap': gap})
    return {**counts, 'answerPositions': dict(sorted(answer_positions.items())), 'uniqueLongestCorrect': len(longest_ids),
            'uniqueLongestIds': longest_ids, 'largerUniqueLongestGaps': conspicuous}


def metrics(knowledge, explore):
    old_dir = PROJECT / 'question-banks/v2-2026-10-03'
    old_map = json.loads((old_dir / 'map-132.json').read_text())
    old_explore = json.loads((old_dir / 'explore-20.json').read_text())
    v1_reference = (PROJECT / 'MAPKAI_QUESTION_BANK_FOR_GPT.txt').read_text()
    v1_questions = {
        lang: {normalize(question) for question in re.findall(r'^' + lang.upper() + r' question: (.+)$', v1_reference, re.M)}
        for lang in ('zh', 'en')
    }
    assert all(len(questions) == 132 for questions in v1_questions.values())
    comparison = {}
    for kind, bank, old in [('map', knowledge, old_map), ('explore', explore, old_explore)]:
        comparison[kind] = {}
        for lang in ('zh', 'en'):
            norm = [normalize(item[lang]['question']) for item in bank]
            old_norm = {normalize(item[lang]['question']) for item in old}
            assert len(norm) == len(set(norm)), (kind, lang, 'new duplicates')
            comparison[kind][lang] = {'exactDuplicatesAgainstV2': sum(value in old_norm for value in norm)}
            assert not comparison[kind][lang]['exactDuplicatesAgainstV2']
            if kind == 'map':
                duplicates = sum(value in v1_questions[lang] for value in norm)
                comparison[kind][lang]['exactDuplicatesAgainstV1'] = duplicates
                assert not duplicates
    explore_measures = {}
    for mode in MODES.values():
        group = [item for item in explore if item['questionMode'] == mode]
        distribution = {code: [0]*4 for code in CODES}
        length_picks = {lang: Counter() for lang in ('zh', 'en')}
        for row in group:
            ids = row['optionIds']
            for i, oid in enumerate(ids):
                distribution[row['optionProfiles'][oid]['subject']][i] += 1
            for lang in ('zh', 'en'):
                options = row[lang]['options']
                selected = max(range(4), key=lambda i: length(options[i]))
                length_picks[lang][row['optionProfiles'][ids[selected]]['subject']] += 1
        counts = [sum(row) for row in distribution.values()]
        assert (min(counts), max(counts)) == ((2, 3) if 'knowledge' in mode else (4, 5))
        explore_measures[mode] = {'positions_ABCD': distribution, 'opportunities': {c: sum(p) for c,p in distribution.items()},
                                  'positionsChosenByLongest': {lang: dict(values) for lang, values in length_picks.items()}}
    combined_positions = {
        code: [sum(explore_measures[mode]['positions_ABCD'][code][pos] for mode in MODES.values()) for pos in range(4)]
        for code in CODES
    }
    assert max(max(positions) for positions in combined_positions.values()) <= 2
    result = {
        'method': 'Length excludes whitespace. Strategies choose first display position when tied. Exploration has no correct answer.',
        'no_exact_copy': comparison,
        'map': {'v3': {lang: mechanics(knowledge, lang) for lang in ('zh', 'en')},
                'v2': {lang: mechanics(old_map, lang) for lang in ('zh', 'en')},
                'bySubject': {code: {lang: mechanics([item for item in knowledge if item['subject'] == code], lang)
                                     for lang in ('zh', 'en')} for code in CODES}},
        'explore': explore_measures, 'exploreCombinedPositions_ABCD': combined_positions,
    }
    return result


def workbook(title, questions, editorial, answer_key=False):
    lines = [f'# {title}', '', 'MapKAI 双语候选 · 2026 年 12 月 12 日', '']
    if questions and 'questionMode' in questions[0]:
        lines += ['请按本轮想先调查的线索或愿意承担的任务作答。不适用时可跳过。',
                  'Choose the lead you would investigate first or the task you would prefer to take on. Skip a situation if it does not fit.', '']
    index = {x['id']: x for x in editorial}
    for item in questions:
        item_id = item['id']
        record = index[item_id]
        if answer_key:
            z = item['zh']
            en = item['en']
            pos = 'ABC'[z['options'].index(z['answer'])]
            lines.extend([f"## {item_id} · {record['concept']}", '', f"**{pos}**　{z['answer']} / {en['answer']}", '',
                          z['explanation'], '', en['explanation'], ''])
            continue
        label = ' · ' + FIELDS[item['subject']] if 'subject' in item else (' · 调查线索' if 'knowledge' in item['questionMode'] else ' · 任务选择')
        lines.extend([f'## {item_id}{label}', ''])
        for lang in ('zh', 'en'):
            block = item[lang]
            lines.extend([block['question'], '', *[f"{'ABCD'[i]}. {choice}" for i, choice in enumerate(block['options'])], ''])
    return '\n'.join(lines).rstrip() + '\n'


def main():
    explore, explore_editorial = make_explore()
    if '--explore-only' in sys.argv:
        save_json(ROOT / 'explore-20.json', explore)
        save_json(ROOT / 'editorial-explore.json', explore_editorial)
        return
    knowledge, knowledge_editorial = make_map()
    sheets = {
        'map-132.json': knowledge, 'explore-20.json': explore,
        'editorial-knowledge.json': knowledge_editorial, 'editorial-explore.json': explore_editorial,
        'review/metrics.json': metrics(knowledge, explore),
    }
    for name, value in sheets.items():
        save_json(ROOT / name, value)
    blueprint = [
        '# v3 命题蓝图', '',
        '面向有好奇心的一般成人及进阶学习者。每道知识题只指定一个主要动作。难度是编辑估计。',
        'Map 以 11 个领域各 12 题补充 v1 与 v2 已覆盖的知识操作。Explore 用 8 道调查题和 12 道任务题观察本轮选择。',
        '',
        '## Map', '', '| 题号 | 领域 | 情境 | 概念 | 知识操作与目标 | 难度及理由 |',
        '| --- | --- | --- | --- | --- | --- |',
    ]
    cell = lambda value: str(value).replace('|', '／').replace('\n', ' ')
    for row in knowledge_editorial:
        values = [row['id'], FIELDS[row['subject']], row['context'], row['concept'],
                  row['cognitiveOperation'] + ' · ' + row['objective'],
                  row['difficultyEstimate'] + ' · ' + row['difficultyReason']]
        blueprint.append('| ' + ' | '.join(map(cell, values)) + ' |')
    blueprint.extend(['', '## Explore', '', '| 题号 | 情境 | 选择条件 | 可选方向（按显示顺序） |',
                      '| --- | --- | --- | --- |'])
    for row in explore_editorial:
        values = [row['id'], row['scenarioType'].replace('_',' '), row['choiceCondition'],
                  '、'.join(DIRECTIONS[entry['direction']][0] for entry in row['mapping'])]
        blueprint.append('| ' + ' | '.join(map(cell, values)) + ' |')
    documents = {
        'blueprint.zh.md': '\n'.join(blueprint) + '\n',
        'map-132.zh-en.md': workbook('Map 知识题 · 132 道', knowledge, knowledge_editorial),
        'explore-20.zh-en.md': workbook('Explore · 20 道日常选择', explore, explore_editorial),
        'map-132-answers.zh-en.md': workbook('Map · 双语答案与解析', knowledge, knowledge_editorial, True),
    }
    for name, content in documents.items():
        (ROOT / name).write_text(content)
    fields_en = ['Generic programmes', 'Education', 'Arts and humanities', 'Social sciences, journalism and information',
                 'Business, administration and law', 'Natural sciences, mathematics and statistics', 'ICT',
                 'Engineering, manufacturing and construction', 'Agriculture, forestry, fisheries and veterinary',
                 'Health and welfare', 'Services']
    preview = {'map': knowledge, 'explore': explore, 'fields': [
        [code, FIELDS[code], fields_en[i], *DIRECTIONS[code]] for i, code in enumerate(CODES)
    ]}
    template = (ROOT / 'authoring/tryout-template.html').read_text()
    (ROOT / 'tryout.html').write_text(template.replace('__BANK_JSON__',
        json.dumps(preview, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')))
    manifest = {
        'version': VERSION, 'principles': 'MapKAI Principles v3 (2026-10-02)',
        'counts': {'knowledge': 132, 'explore': 20, 'bilingualItems': 152, 'stableOptionIds': 476},
        'status': 'editorial candidate / awaiting human tryout',
        'realUserTryoutPerformed': False, 'runtimeActivated': False,
        'files': {name: {'sha256': hash_file(ROOT / name), 'bytes': (ROOT / name).stat().st_size}
                  for name in sorted([*sheets, *documents, "tryout.html"])},
    }
    save_json(ROOT / 'manifest.json', manifest)
    print('Built 132 Map questions and 20 Explore questions.')


if __name__ == '__main__':
    main()
