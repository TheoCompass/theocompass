import test from 'node:test';
import assert from 'node:assert/strict';
import {
  expectedTargets,
  missingTargets,
  planDenomination,
  planQuestionContent,
  planQuestionHidden,
  scopeQuestions,
} from '../lib/apply.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';

const it = (key, target, value) => ({ key, target, value, label: key, rationale: 'r', score: 5, sources: [], decision: 'implement', appliedAt: null });

const questionRecord = {
  id: 'GOD_01',
  options: [
    { id: 'GOD_01_A01', answer_text: 'One God in three persons', theological_label: 'Trinitarian', description: 'desc A01' },
    { id: 'GOD_01_A02', answer_text: 'One God in three modes', theological_label: 'Modalist', description: 'desc A02' },
  ],
  hidden_dimensions: null,
};

test('question content: edits existing option fields and sends the full option list', () => {
  const plan = planQuestionContent(
    'GOD_01',
    questionRecord,
    [
      it('a', 'option:GOD_01_A01:answer_text', '  One God, three co-equal persons  '),
      it('b', 'option:GOD_01_A02:description', 'Updated description'),
    ],
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.method, 'PATCH');
  assert.equal(plan.path, '/api/admin/questions/GOD_01');
  assert.deepEqual(plan.body.options, [
    { id: 'GOD_01_A01', answer_text: 'One God, three co-equal persons', theological_label: 'Trinitarian', description: 'desc A01' },
    { id: 'GOD_01_A02', answer_text: 'One God in three modes', theological_label: 'Modalist', description: 'Updated description' },
  ]);
  assert.deepEqual(plan.applied.map((i) => i.key), ['a', 'b']);
});

test('question content: rejects unsupported fields, unknown options and empty answer text', () => {
  const unsupported = planQuestionContent('GOD_01', questionRecord, [it('a', 'option:GOD_01_A01:scoring', 'x')]);
  assert.equal(unsupported.ok, false);
  assert.match(unsupported.errors[0].message, /unsupported target/);
  const unknown = planQuestionContent('GOD_01', questionRecord, [it('a', 'option:GOD_01_A99:answer_text', 'x')]);
  assert.equal(unknown.ok, false);
  assert.match(unknown.errors[0].message, /not on question/);
  const empty = planQuestionContent('GOD_01', questionRecord, [it('a', 'option:GOD_01_A01:answer_text', '   ')]);
  assert.equal(empty.ok, false);
  const nonString = planQuestionContent('GOD_01', questionRecord, [it('a', 'option:GOD_01_A01:answer_text', 7)]);
  assert.equal(nonString.ok, false);
});

test('hidden scoring: merges into the 12 axes, keeps untouched values, encodes N/A', () => {
  const record = {
    id: 'GOD_01',
    hidden_dimensions: { Theol_Cons_Lib: 85, Social_Cons_Lib: 40, Literal_Crit: 0 },
  };
  const plan = planQuestionHidden('GOD_01', record, [
    it('a', 'hidden:theol_cons_lib', '20'),
    it('b', 'hidden:Social_Cons_Lib', 'N/A'),
    it('c', 'hidden:Literal_Crit', null),
  ]);
  assert.equal(plan.ok, true);
  assert.equal(plan.path, '/api/admin/questions/GOD_01/hidden');
  assert.deepEqual(Object.keys(plan.body.axes), [...AXIS_KEYS]);
  assert.equal(plan.body.axes.Theol_Cons_Lib, 20);
  assert.equal(plan.body.axes.Social_Cons_Lib, 'N/A');
  assert.equal(plan.body.axes.Literal_Crit, 'N/A');
  assert.equal(plan.body.axes.Intellect_Exper, 'N/A');
  assert.deepEqual(plan.applied.map((i) => i.key), ['a', 'b', 'c']);
});

test('hidden scoring: rejects out-of-range values and unknown axes', () => {
  const high = planQuestionHidden('GOD_01', questionRecord, [it('a', 'hidden:Theol_Cons_Lib', 101)]);
  assert.equal(high.ok, false);
  const negative = planQuestionHidden('GOD_01', questionRecord, [it('a', 'hidden:Theol_Cons_Lib', -1)]);
  assert.equal(negative.ok, false);
  const wrong = planQuestionHidden('GOD_01', questionRecord, [it('a', 'hidden:Not_An_Axis', 50)]);
  assert.equal(wrong.ok, false);
  const text = planQuestionHidden('GOD_01', questionRecord, [it('a', 'hidden:Theol_Cons_Lib', 'high')]);
  assert.equal(text.ok, false);
});

const scoringRecord = {
  id: 'GOD_01',
  hidden_dimensions: { Theol_Cons_Lib: 85 },
  options: [
    { id: 'GOD_01_A01', scoring: { Theol_Cons_Lib: 10, Social_Cons_Lib: 0 } },
    { id: 'GOD_01_A02', scoring: { Theol_Cons_Lib: 90, Social_Cons_Lib: 0 } },
  ],
};

test('hidden scoring: answer scoring and hidden weights plan their own requests', () => {
  const plan = planQuestionHidden('GOD_01', scoringRecord, [
    it('s', 'scoring:Theol_Cons_Lib', [
      { option_id: 'GOD_01_A01', answer_text: 'A', score: 20 },
      { option_id: 'GOD_01_A02', answer_text: 'B', score: 'N/A' },
    ]),
    it('h', 'hidden:Theol_Cons_Lib', 60),
  ]);
  assert.equal(plan.ok, true);
  assert.equal(plan.requests.length, 2);
  assert.equal(plan.requests[0].path, '/api/admin/questions/GOD_01/scoring');
  assert.deepEqual(Object.keys(plan.requests[0].body.options.GOD_01_A01), [...AXIS_KEYS]);
  assert.equal(plan.requests[0].body.options.GOD_01_A01.Theol_Cons_Lib, 20);
  assert.equal(plan.requests[0].body.options.GOD_01_A02.Theol_Cons_Lib, 'N/A');
  assert.equal(plan.requests[0].body.options.GOD_01_A01.Social_Cons_Lib, 0);
  assert.equal(plan.requests[1].path, '/api/admin/questions/GOD_01/hidden');
  assert.equal(plan.requests[1].body.axes.Theol_Cons_Lib, 60);
  assert.deepEqual(plan.applied.map((i) => i.key), ['s', 'h']);
  // A matrix-only plan exposes just the scoring request.
  const onlyScoring = planQuestionHidden('GOD_01', scoringRecord, [it('s', 'scoring:Theol_Cons_Lib', [{ option_id: 'GOD_01_A01', score: 20 }, { option_id: 'GOD_01_A02', score: 70 }])]);
  assert.equal(onlyScoring.ok, true);
  assert.equal(onlyScoring.path, '/api/admin/questions/GOD_01/scoring');
  assert.equal(onlyScoring.method, 'PATCH');
});

test('hidden scoring: an answer-scoring list must cover every option once with 0-100 or N/A', () => {
  const plan = (value) => planQuestionHidden('GOD_01', scoringRecord, [it('s', 'scoring:Theol_Cons_Lib', value)]);
  assert.match(plan([{ option_id: 'GOD_01_A01', score: 10 }]).errors[0].message, /missing/);
  assert.match(plan([{ option_id: 'GOD_01_A01', score: 10 }, { option_id: 'GOD_01_A01', score: 20 }, { option_id: 'GOD_01_A02', score: 30 }]).errors[0].message, /twice/);
  assert.match(plan([{ option_id: 'GOD_01_A01', score: 101 }, { option_id: 'GOD_01_A02', score: 30 }]).errors[0].message, /0-100/);
  assert.match(plan([{ option_id: 'GOD_01_A09', score: 10 }, { option_id: 'GOD_01_A02', score: 30 }]).errors[0].message, /not on question/);
  assert.equal(plan([{ option_id: 'GOD_01_A01', score: 'N/A' }, { option_id: 'GOD_01_A02', score: null }]).ok, true);
  assert.equal(plan({ GOD_01_A01: 10, GOD_01_A02: 20 }).ok, false);
});

const denomData = {
  denomination: { id: 'DENOM_001', name: 'The Apostolic Church', family: 'Apostolic & Early Christianity', description: 'Old desc', founded_year: 'c. 30 AD', est_members_global: 100 },
  answers: [
    { question_id: 'GOD_01', answer_text: 'One God in three persons', certainty: 'Certain', tolerance: 'Discerning', option_ids: ['GOD_01_A01'] },
  ],
  questions: [
    {
      id: 'GOD_01',
      options: [
        { id: 'GOD_01_A01', answer_text: 'One God in three persons' },
        { id: 'GOD_01_A02', answer_text: 'One God in three modes' },
      ],
    },
    { id: 'GOD_04', options: [{ id: 'GOD_04_A01' }, { id: 'GOD_04_A02' }] },
  ],
};

test('denomination: profile fields, answer fields and a new answer in one PATCH', () => {
  const plan = planDenomination('DENOM_001', denomData, [
    it('d', 'denomination:description', '  New description  '),
    it('m', 'denomination:est_members_global', 25000000),
    it('c', 'answer:GOD_01:certainty', 'Leaning'),
    it('t', 'answer:GOD_01:tolerance', 'Opposed'),
    it('o', 'answer:GOD_01:option_ids', ['GOD_01_A02']),
    it('n', 'answer:GOD_04:option_ids', ['GOD_04_A01']),
  ]);
  assert.equal(plan.ok, true);
  assert.equal(plan.path, '/api/admin/denominations/DENOM_001');
  assert.equal(plan.body.description, 'New description');
  assert.equal(plan.body.est_members_global, 25000000);
  const god01 = plan.body.answers.find((a) => a.question_id === 'GOD_01');
  assert.equal(god01.certainty, 'Leaning');
  assert.equal(god01.tolerance, 'Opposed');
  assert.deepEqual(god01.option_ids, ['GOD_01_A02']);
  const god04 = plan.body.answers.find((a) => a.question_id === 'GOD_04');
  assert.deepEqual(god04, { question_id: 'GOD_04', answer_text: '', certainty: '', tolerance: '', option_ids: ['GOD_04_A01'] });
  assert.deepEqual(plan.body.answers.map((a) => a.question_id), ['GOD_01', 'GOD_04']);
  assert.deepEqual(plan.applied.map((i) => i.key), ['d', 'm', 'c', 't', 'o', 'n']);
});

test('denomination: text answer clears option_ids; conflict with option_ids is rejected', () => {
  const text = planDenomination('DENOM_001', denomData, [it('x', 'answer:GOD_01:answer_text', 'A text-only answer')]);
  assert.equal(text.ok, true);
  const god01 = text.body.answers.find((a) => a.question_id === 'GOD_01');
  assert.equal(god01.answer_text, 'A text-only answer');
  assert.deepEqual(god01.option_ids, []);

  const conflict = planDenomination('DENOM_001', denomData, [
    it('x', 'answer:GOD_01:answer_text', 'A text-only answer'),
    it('y', 'answer:GOD_01:option_ids', ['GOD_01_A01']),
  ]);
  assert.equal(conflict.ok, false);
  assert.match(conflict.errors[0].message, /both answer_text and option_ids/);

  // Approving both is fine when the approved text is exactly what the
  // approved option_ids resolve to — in either order.
  const pair = [
    it('x', 'answer:GOD_01:answer_text', 'One God in three modes'),
    it('y', 'answer:GOD_01:option_ids', ['GOD_01_A02']),
  ];
  for (const items of [pair, [...pair].reverse()]) {
    const both = planDenomination('DENOM_001', denomData, items);
    assert.equal(both.ok, true);
    const a = both.body.answers.find((x) => x.question_id === 'GOD_01');
    assert.equal(a.answer_text, 'One God in three modes');
    assert.deepEqual(a.option_ids, ['GOD_01_A02']);
  }
});

test('denomination scopes slice question sets by nested mode flags', () => {
  const q = (id, modes) => ({ id, modes });
  const questions = [
    q('Q_QUICK', { quick: true, standard: true, deep: true }),
    q('Q_STD', { quick: false, standard: true, deep: true }),
    q('Q_DEEP', { quick: false, standard: false, deep: true }),
  ];
  assert.deepEqual(scopeQuestions(questions, 'quick').map((x) => x.id), ['Q_QUICK']);
  assert.deepEqual(scopeQuestions(questions, 'standard-extra').map((x) => x.id), ['Q_STD']);
  assert.deepEqual(scopeQuestions(questions, 'deep-extra').map((x) => x.id), ['Q_DEEP']);
  assert.equal(scopeQuestions(questions).length, 3);
  assert.equal(scopeQuestions(questions, 'all').length, 3);

  const record = { questions };
  assert.deepEqual(expectedTargets('denomination-data', record, 'metadata'), [
    'denomination:name',
    'denomination:family',
    'denomination:founded_year',
    'denomination:region_origin',
    'denomination:description',
    'denomination:est_members_global',
    'denomination:is_active',
  ]);
  assert.deepEqual(expectedTargets('denomination-data', record, 'quick'), [
    'answer:Q_QUICK:answer_text',
    'answer:Q_QUICK:certainty',
    'answer:Q_QUICK:tolerance',
    'answer:Q_QUICK:option_ids',
  ]);
  assert.equal(expectedTargets('denomination-data', record, 'standard-extra').length, 4);
  assert.equal(expectedTargets('denomination-data', record, 'deep-extra').length, 4);
  // all/default: 7 profile fields + 4 fields for each of the 3 questions
  assert.equal(expectedTargets('denomination-data', record).length, 7 + 12);
  // metadata scope never asks for answers
  assert.equal(missingTargets('denomination-data', record, [{ target: 'denomination:name' }], 'metadata').length, 6);
});

test('denomination: rejects bad values, unknown questions/options and empty answers', () => {
  assert.equal(planDenomination('DENOM_001', denomData, [it('e', 'denomination:est_members_global', '10-20 million')]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('q', 'answer:GOD_99:certainty', 'Certain')]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('o', 'answer:GOD_01:option_ids', ['GOD_04_A01'])]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('c', 'answer:GOD_01:certainty', 'Pretty sure')]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('c', 'answer:GOD_01:certainty', 'Pretty Sure')]).ok, true);
  assert.equal(planDenomination('DENOM_001', denomData, [it('e', 'answer:GOD_04:certainty', 'Certain')]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('u', 'answer:new:foo', 'x')]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('u', 'denomination:not_a_field', 'x')]).ok, false);
  assert.equal(planDenomination('DENOM_001', denomData, [it('u', 'whatever:value', 'x')]).ok, false);
});

test('question content: question:text updates the wording and keeps all options', () => {
  const plan = planQuestionContent('GOD_01', { ...questionRecord, full_text: 'Old wording?' }, [
    it('t', 'question:text', '  Which statement best describes God?  '),
  ]);
  assert.equal(plan.ok, true);
  assert.equal(plan.body.full_text, 'Which statement best describes God?');
  assert.equal(plan.body.options.length, 2);
  assert.deepEqual(plan.applied.map((i) => i.key), ['t']);

  const empty = planQuestionContent('GOD_01', questionRecord, [it('t', 'question:text', '   ')]);
  assert.equal(empty.ok, false);
  const nonString = planQuestionContent('GOD_01', questionRecord, [it('t', 'question:text', 7)]);
  assert.equal(nonString.ok, false);
});

test('missingTargets reports every omitted piece of question content', () => {
  const all = [
    'question:text',
    'option:GOD_01_A01:answer_text',
    'option:GOD_01_A01:description',
    'option:GOD_01_A01:theological_label',
    'option:GOD_01_A02:answer_text',
    'option:GOD_01_A02:description',
    'option:GOD_01_A02:theological_label',
  ].map((target) => ({ target }));

  assert.deepEqual(missingTargets('question-content', questionRecord, all), []);
  const withoutWording = all.filter((i) => i.target !== 'question:text');
  assert.deepEqual(missingTargets('question-content', questionRecord, withoutWording), ['question:text']);
  const reduced = all.filter((i) => i.target !== 'option:GOD_01_A02:description');
  assert.deepEqual(missingTargets('question-content', questionRecord, reduced), ['option:GOD_01_A02:description']);
});

test('missingTargets reports every omitted hidden weight and answer-scoring list (case-insensitive)', () => {
  const hidden = AXIS_KEYS.map((axis) => ({ target: `hidden:${axis}` }));
  const scoring = AXIS_KEYS.map((axis) => ({ target: `scoring:${axis}` }));
  const all = [...scoring, ...hidden];
  assert.deepEqual(missingTargets('question-hidden', {}, all), []);
  assert.deepEqual(missingTargets('question-hidden', {}, [...scoring, ...hidden.slice(1)]), ['hidden:Theol_Cons_Lib']);
  assert.deepEqual(missingTargets('question-hidden', {}, hidden), scoring.map((s) => s.target));
  assert.deepEqual(expectedTargets('question-hidden').slice(0, 12), scoring.map((s) => s.target));
});
