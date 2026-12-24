// Sparse save protocol + independent certainty/evidence warning (v2).
// A model emits only changed/evidence targets; the server materialises the rest
// as automatic keeps. Inferred-only evidence at Certain is a review warning, not
// a certainty cap or a blocking error.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AUTO_KEEP_RATIONALE, briefTargetValue, materializeSparseItems } from '../lib/sparse.js';
import { answerCertaintyEvidenceFindings } from '../../../shared/rules/authoring.js';

const brief = {
  phase: 'denomination-data',
  targets: [
    'answer:GOD_01:answer_text',
    'answer:GOD_01:certainty',
    'answer:GOD_01:tolerance',
    'answer:GOD_01:option_ids',
    'answer:GOD_02:answer_text',
    'answer:GOD_02:certainty',
    'answer:GOD_02:tolerance',
    'answer:GOD_02:option_ids',
  ],
  record: {
    answers: [
      {
        question_id: 'GOD_01',
        answer_text: 'One God in three persons',
        certainty: 'Certain',
        tolerance: 'Discerning',
        option_ids: ['GOD_01_A01'],
      },
      {
        question_id: 'GOD_02',
        answer_text: 'God is one person',
        certainty: 'Pretty Sure',
        tolerance: 'Charitable',
        option_ids: ['GOD_02_A01'],
      },
    ],
  },
};

test('sparse save expands 8 targets from 2 proposals and auto-keeps the rest', () => {
  const result = materializeSparseItems(brief, [
    {
      target: 'answer:GOD_01:answer_text',
      value: 'One God in three co-equal persons',
      rationale: 'Handbook §1 states three co-equal persons.',
      sources: [{ title: 'Handbook', url: 'https://example.org/handbook', strength: 'primary' }],
    },
    {
      target: 'answer:GOD_02:answer_text',
      sources: [{ title: 'Second handbook', url: 'https://example.org/handbook-2', strength: 'secondary' }],
    },
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.proposed, 2);
  assert.equal(result.items.length, 8);
  const byTarget = new Map(result.items.map((item) => [item.target, item]));

  const changed = byTarget.get('answer:GOD_01:answer_text');
  assert.equal(changed.kind, 'change');
  assert.equal(changed.before, 'One God in three persons');
  assert.equal(changed.value, 'One God in three co-equal persons');
  assert.equal(changed.score, 5);
  assert.deepEqual(changed.sources.map((s) => s.strength), ['primary']);

  // Citation-only proposal: value omitted keeps the current value as a keep.
  const citationOnly = byTarget.get('answer:GOD_02:answer_text');
  assert.equal(citationOnly.kind, 'keep');
  assert.equal(citationOnly.value, 'God is one person');
  assert.equal(citationOnly.score, 3);
  assert.equal(citationOnly.auto, undefined);
  assert.match(citationOnly.rationale, /evidence supplied/);

  const auto = byTarget.get('answer:GOD_02:certainty');
  assert.equal(auto.kind, 'keep');
  assert.equal(auto.auto, true);
  assert.equal(auto.score, 1);
  assert.equal(auto.rationale, AUTO_KEEP_RATIONALE);
  assert.deepEqual(auto.sources, []);
  assert.deepEqual(auto.value, 'Pretty Sure');
  assert.deepEqual(byTarget.get('answer:GOD_01:option_ids').value, ['GOD_01_A01']);
});

test('sparse save reports only the bad proposals instead of failing on shape', () => {
  const notArray = materializeSparseItems(brief, 'nope');
  assert.equal(notArray.ok, false);
  const empty = materializeSparseItems(brief, []);
  assert.equal(empty.ok, false);
  const unknown = materializeSparseItems(brief, [{ target: 'answer:GOD_09:certainty', value: 'Leaning', rationale: 'x' }]);
  assert.equal(unknown.ok, false);
  assert.match(unknown.errors[0], /not a target of this task scope/);
  const duplicate = materializeSparseItems(brief, [
    { target: 'answer:GOD_02:certainty', value: 'Pretty Sure', rationale: 'Same value is a keep.' },
    { target: 'answer:god_02:certainty', value: 'Leaning', rationale: 'Second proposal for the same target.' },
  ]);
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.errors[0], /more than once/);
  const noRationale = materializeSparseItems(brief, [{ target: 'answer:GOD_02:certainty', value: 'Leaning' }]);
  assert.equal(noRationale.ok, false);
  assert.match(noRationale.errors[0], /need a rationale/);
});

test('briefTargetValue reads profile, answer and missing answer values', () => {
  const denomBrief = {
    phase: 'denomination-data',
    record: {
      denomination: { description: 'Old', founded_year: 33 },
      answers: [{ question_id: 'GOD_01', answer_text: 'A', option_ids: ['GOD_01_A01'] }],
    },
  };
  assert.equal(briefTargetValue('denomination-data', denomBrief.record, 'denomination:description'), 'Old');
  assert.equal(briefTargetValue('denomination-data', denomBrief.record, 'answer:GOD_01:answer_text'), 'A');
  assert.equal(briefTargetValue('denomination-data', denomBrief.record, 'answer:GOD_01:tolerance'), '');
  assert.deepEqual(briefTargetValue('denomination-data', denomBrief.record, 'answer:GOD_02:option_ids'), []);
});

function attentionFindings(certainty, sources) {
  const result = materializeSparseItems(brief, [
    {
      target: 'answer:GOD_01:answer_text',
      rationale: 'Checked against the cited source.',
      sources,
    },
    { target: 'answer:GOD_01:certainty', value: certainty, rationale: 'Follows from the evidence.' },
  ]);
  assert.equal(result.ok, true);
  return answerCertaintyEvidenceFindings(result.items);
}

const written = (strength) => [{ title: 'Source', url: 'https://example.org/source', strength }];
const inferred = [{ title: 'Inferred', inferred: true }];

test('Certain with a written source is never capped by its source class', () => {
  for (const strength of ['primary', 'strong_secondary', 'secondary', 'contested']) {
    assert.deepEqual(attentionFindings('Certain', written(strength)), [], strength);
  }
  // A legacy citation without a recorded strength is not treated as inferred or capped.
  assert.deepEqual(attentionFindings('Certain', [{ title: 'Legacy', url: 'https://example.org/legacy' }]), []);
});

test('inferred-only evidence at Certain is a review warning, not a block', () => {
  const warning = attentionFindings('Certain', inferred);
  assert.equal(warning.length, 1);
  assert.equal(warning[0].rule, 'authoring_certainty_inferred_attention');
  assert.equal(warning[0].severity, 'warning');
  assert.equal(warning[0].target, 'answer:GOD_01:certainty');
  assert.match(warning[0].message, /certainty and evidence strength are independent/);
  // Any lower certainty on inferred-only evidence is clean, and mixed evidence is not flagged.
  for (const certainty of ['Pretty Sure', 'Leaning', 'Not Sure']) {
    assert.deepEqual(attentionFindings(certainty, inferred), [], certainty);
  }
  assert.deepEqual(attentionFindings('Certain', [...inferred, ...written('secondary')]), []);
});
