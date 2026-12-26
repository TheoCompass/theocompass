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

const scoringRecord = {
  id: 'GOD_01',
  hidden_dimensions: { Theol_Cons_Lib: 85 },
  options: [
    { id: 'GOD_01_A01', scoring: { Theol_Cons_Lib: 10, Social_Cons_Lib: 0 } },
    { id: 'GOD_01_A02', scoring: { Theol_Cons_Lib: 90, Social_Cons_Lib: 0 } },
  ],
};

test('hidden scoring: one axis item carries the weight and the answer scoring into both PATCHes', () => {
  const plan = planQuestionHidden('GOD_01', scoringRecord, [
    it('axis.theol', 'axis:theol_cons_lib', {
      hidden: '60',
      scoring: [
        { option_id: 'GOD_01_A01', answer_text: 'A', score: 20 },
        { option_id: 'GOD_01_A02', answer_text: 'B', score: 'N/A' },
      ],
    }),
  ]);
  assert.equal(plan.ok, true);
  assert.equal(plan.requests.length, 2);
  assert.equal(plan.requests[0].path, '/api/admin/questions/GOD_01/scoring');
  assert.equal(plan.requests[1].path, '/api/admin/questions/GOD_01/hidden');
  assert.deepEqual(Object.keys(plan.requests[0].body.options.GOD_01_A01), [...AXIS_KEYS]);
  assert.equal(plan.requests[0].body.options.GOD_01_A01.Theol_Cons_Lib, 20);
  assert.equal(plan.requests[0].body.options.GOD_01_A02.Theol_Cons_Lib, 'N/A');
  assert.equal(plan.requests[0].body.options.GOD_01_A01.Social_Cons_Lib, 0);
  assert.deepEqual(Object.keys(plan.requests[1].body.axes), [...AXIS_KEYS]);
  assert.equal(plan.requests[1].body.axes.Theol_Cons_Lib, 60);
  assert.equal(plan.requests[1].body.axes.Social_Cons_Lib, 'N/A');
  assert.deepEqual(plan.applied.map((i) => i.key), ['axis.theol']);
});

test('hidden scoring: merges untouched values and encodes N/A for both halves', () => {
  const record = { ...scoringRecord, hidden_dimensions: { Theol_Cons_Lib: 85, Social_Cons_Lib: 40, Literal_Crit: 0 } };
  const plan = planQuestionHidden('GOD_01', record, [
    it('a', 'axis:Social_Cons_Lib', {
      hidden: 'N/A',
      scoring: [{ option_id: 'GOD_01_A01', score: 0 }, { option_id: 'GOD_01_A02', score: 0 }],
    }),
  ]);
  assert.equal(plan.ok, true);
  assert.equal(plan.requests[1].body.axes.Theol_Cons_Lib, 85);
  assert.equal(plan.requests[1].body.axes.Social_Cons_Lib, 'N/A');
  assert.equal(plan.requests[1].body.axes.Literal_Crit, 0);
  assert.equal(plan.requests[1].body.axes.Intellect_Exper, 'N/A');
  assert.equal(plan.requests[0].body.options.GOD_01_A01.Social_Cons_Lib, 0);
  assert.equal(plan.requests[0].body.options.GOD_01_A01.Theol_Cons_Lib, 10);
});

test('hidden scoring: rejects out-of-range or malformed weights, unknown or legacy targets, and bad scoring lists', () => {
  const full = [{ option_id: 'GOD_01_A01', score: 10 }, { option_id: 'GOD_01_A02', score: 30 }];
  const plan = (value, target = 'axis:Theol_Cons_Lib') => planQuestionHidden('GOD_01', scoringRecord, [it('a', target, value)]);
  assert.match(plan({ hidden: 101, scoring: full }).errors[0].message, /0-100/);
  assert.match(plan({ hidden: -1, scoring: full }).errors[0].message, /0-100/);
  assert.match(plan({ hidden: 'high', scoring: full }).errors[0].message, /0-100/);
  assert.match(plan({ hidden: 50, scoring: full }, 'axis:Not_An_Axis').errors[0].message, /unsupported target/);
  // The old split targets are no longer accepted.
  assert.match(plan(50, 'hidden:Theol_Cons_Lib').errors[0].message, /unsupported target/);
  assert.match(plan(full, 'scoring:Theol_Cons_Lib').errors[0].message, /unsupported target/);
  // The value must be the combined {hidden, scoring} object.
  assert.match(plan(50).errors[0].message, /must be \{hidden, scoring/);
  assert.match(plan({ hidden: 50 }).errors[0].message, /must be \{hidden, scoring/);
  assert.match(plan({ hidden: 50, scoring: { GOD_01_A01: 10 } }).errors[0].message, /must be \{hidden, scoring/);
  // An answer-scoring list must cover every option once with 0-100 or N/A.
  assert.match(plan({ hidden: 50, scoring: [{ option_id: 'GOD_01_A01', score: 10 }] }).errors[0].message, /missing/);
  assert.match(plan({ hidden: 50, scoring: [{ option_id: 'GOD_01_A01', score: 10 }, { option_id: 'GOD_01_A01', score: 20 }, { option_id: 'GOD_01_A02', score: 30 }] }).errors[0].message, /twice/);
  assert.match(plan({ hidden: 50, scoring: [{ option_id: 'GOD_01_A01', score: 101 }, { option_id: 'GOD_01_A02', score: 30 }] }).errors[0].message, /0-100/);
  assert.match(plan({ hidden: 50, scoring: [{ option_id: 'GOD_01_A09', score: 10 }, { option_id: 'GOD_01_A02', score: 30 }] }).errors[0].message, /not on question/);
  assert.equal(plan({ hidden: 'N/A', scoring: [{ option_id: 'GOD_01_A01', score: 'N/A' }, { option_id: 'GOD_01_A02', score: null }] }).ok, true);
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
  const q = (id, modes) => ({ id, modes, options: [{ id: `${id}_A` }, { id: `${id}_B` }] });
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

test('denomination: a blank answer is written only as a valid silence pair', () => {
  const silence = planDenomination('DENOM_001', denomData, [
    it('c', 'answer:GOD_04:certainty', 'Not Sure'),
    it('t', 'answer:GOD_04:tolerance', 'Discerning'),
  ]);
  assert.equal(silence.ok, true);
  const row = silence.body.answers.find((a) => a.question_id === 'GOD_04');
  assert.deepEqual(row, { question_id: 'GOD_04', answer_text: '', certainty: 'Not Sure', tolerance: 'Discerning', option_ids: [] });
  const wrong = planDenomination('DENOM_001', denomData, [
    it('c', 'answer:GOD_04:certainty', 'Not Sure'),
    it('t', 'answer:GOD_04:tolerance', 'Charitable'),
  ]);
  assert.equal(wrong.ok, false);
  assert.match(wrong.errors[0].message, /silence pair/);
});

test('denomination: clearing an answer is only accepted when the row becomes a silence', () => {
  const cleared = planDenomination('DENOM_001', denomData, [
    it('x', 'answer:GOD_01:answer_text', ''),
    it('t', 'answer:GOD_01:tolerance', 'Opposed'),
  ]);
  assert.equal(cleared.ok, true);
  const row = cleared.body.answers.find((a) => a.question_id === 'GOD_01');
  assert.deepEqual(row, { question_id: 'GOD_01', answer_text: '', certainty: 'Certain', tolerance: 'Opposed', option_ids: [] });
  // Certain + Discerning is not a silence pair, so a blank answer is refused.
  const bad = planDenomination('DENOM_001', denomData, [it('x', 'answer:GOD_01:answer_text', '')]);
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0].message, /silence pair/);
  // Non-string answer text is still rejected.
  assert.equal(planDenomination('DENOM_001', denomData, [it('x', 'answer:GOD_01:answer_text', 7)]).ok, false);

  // A silence from an option-backed row clears both option_ids and answer_text.
  const optionBacked = {
    ...denomData,
    answers: [
      { question_id: 'GOD_01', answer_text: 'A view', certainty: 'Certain', tolerance: 'Opposed', option_ids: ['GOD_01_A01'] },
    ],
  };
  const bothCleared = planDenomination('DENOM_001', optionBacked, [
    it('ids', 'answer:GOD_01:option_ids', []),
    it('x', 'answer:GOD_01:answer_text', ''),
  ]);
  assert.equal(bothCleared.ok, true, JSON.stringify(bothCleared.errors));
  assert.deepEqual(bothCleared.body.answers[0], {
    question_id: 'GOD_01', answer_text: '', certainty: 'Certain', tolerance: 'Opposed', option_ids: [],
  });
  // Item order does not matter: option_ids first, then answer_text.
  const reversed = planDenomination('DENOM_001', optionBacked, [
    it('x', 'answer:GOD_01:answer_text', ''),
    it('ids', 'answer:GOD_01:option_ids', []),
  ]);
  assert.equal(reversed.ok, true, JSON.stringify(reversed.errors));
  assert.deepEqual(reversed.body.answers[0].option_ids, []);

  // Clearing option_ids while keeping a free-text answer would leave text with
  // no backing option; the planner refuses it.
  const idsOnly = planDenomination('DENOM_001', optionBacked, [it('ids', 'answer:GOD_01:option_ids', [])]);
  assert.equal(idsOnly.ok, false);
  assert.match(idsOnly.errors[0].message, /clears option_ids but keeps its answer text/);
  // Clearing both sides with labels that are not a silence pair is refused.
  const badPair = planDenomination('DENOM_001', optionBacked, [
    it('x', 'answer:GOD_01:answer_text', ''),
    it('ids', 'answer:GOD_01:option_ids', []),
    it('t', 'answer:GOD_01:tolerance', 'Charitable'),
  ]);
  assert.equal(badPair.ok, false);
  assert.match(badPair.errors[0].message, /silence pair/);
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

test('missingTargets expects one axis item per dimension (12 total, case-insensitive)', () => {
  const expected = AXIS_KEYS.map((axis) => `axis:${axis}`);
  assert.deepEqual(expectedTargets('question-hidden'), expected);
  const all = expected.map((target) => ({ target }));
  assert.deepEqual(missingTargets('question-hidden', {}, all), []);
  assert.deepEqual(missingTargets('question-hidden', {}, all.slice(1)), ['axis:Theol_Cons_Lib']);
  assert.deepEqual(missingTargets('question-hidden', {}, all.map(({ target }) => ({ target: target.toUpperCase() }))), []);
  // Split legacy items no longer cover an axis.
  assert.equal(missingTargets('question-hidden', {}, [{ target: 'scoring:Theol_Cons_Lib' }, { target: 'hidden:Theol_Cons_Lib' }]).length, 12);
});
