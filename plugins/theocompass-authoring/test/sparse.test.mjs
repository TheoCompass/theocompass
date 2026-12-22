// Sparse save protocol + enforced §3.3 certainty caps (v2).
// A model emits only changed/evidence targets; the server materialises the rest
// as automatic keeps, and the deterministic gate refuses certainty that its
// citations cannot support.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AUTO_KEEP_RATIONALE, briefTargetValue, materializeSparseItems } from '../lib/sparse.js';
import { answerCertaintyCapFindings } from '../../../shared/rules/authoring.js';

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

function capFindings(certainty, sources) {
  const result = materializeSparseItems(brief, [
    {
      target: 'answer:GOD_01:answer_text',
      rationale: 'Checked against the cited source.',
      sources,
    },
    { target: 'answer:GOD_01:certainty', value: certainty, rationale: 'Follows from the evidence.' },
  ]);
  assert.equal(result.ok, true);
  return answerCertaintyCapFindings(result.items);
}

const written = (strength) => [{ title: 'Source', url: 'https://example.org/source', strength }];
const inferred = [{ title: 'Inferred', inferred: true }];

test('certainty caps: Certain needs primary or settled scholarship evidence', () => {
  assert.deepEqual(capFindings('Certain', written('primary')), []);
  assert.deepEqual(capFindings('Certain', written('strong_secondary')), []);
  const secondary = capFindings('Certain', written('secondary'));
  assert.equal(secondary.length, 1);
  assert.equal(secondary[0].rule, 'authoring_certainty_cap');
  assert.equal(secondary[0].severity, 'error');
  assert.equal(secondary[0].target, 'answer:GOD_01:certainty');
  assert.match(secondary[0].message, /supports at most "Pretty Sure"/);
  // No strength recorded on an old citation cannot be judged yet.
  assert.deepEqual(capFindings('Certain', [{ title: 'Legacy', url: 'https://example.org/legacy' }]), []);
});

test('certainty caps: contested caps at Leaning, inferred caps at Pretty Sure, Not Sure is always allowed', () => {
  assert.equal(capFindings('Pretty Sure', written('secondary')).length, 0);
  assert.equal(capFindings('Pretty Sure', written('contested')).length, 1);
  // An inferred stance can be Not Sure, Leaning or Pretty Sure by how strongly the context supports it — never Certain.
  assert.equal(capFindings('Pretty Sure', inferred).length, 0);
  assert.equal(capFindings('Certain', inferred).length, 1);
  assert.deepEqual(capFindings('Leaning', inferred), []);
  assert.deepEqual(capFindings('Not Sure', inferred), []);
  // The strongest cited source sets the cap: primary + contested still allows Certain.
  assert.deepEqual(capFindings('Certain', [...written('contested'), ...written('primary')]), []);
});
