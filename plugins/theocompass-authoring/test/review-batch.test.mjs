import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApplyPlan,
  formatSummary,
  groupIds,
  storedSourcesCompatible,
  summarizeReport,
} from '../scripts/review-batch.mjs';

const DESC_A = 'Clement restricts the afterlife hope to the righteous and warns the wicked of judgement after death.';
const DESC_B = 'Irenaeus reports the body holds this view while rejecting its implications for the resurrection of the flesh.';
const DESC_C = "Inferred from the group's strict Second Temple Jewish framework and its rejection of Pauline resurrection language.";

const S1 = { sid: 'S1', citation_text: 'Clement, Stromata 7', description: '', url: 'https://example.org/c', retrieved_at: '2026-01-01', is_inferred: false, source_strength: 'secondary' };
const S2 = { sid: 'S2', citation_text: 'Irenaeus, Against Heresies 5', description: '', url: 'https://example.org/i', retrieved_at: '2026-01-02', is_inferred: false, source_strength: 'primary' };

function source(id, base, description = '') {
  return { id, ...base, description };
}

function report(rows, id = 'DENOM_016', scope = 'quick') {
  return {
    generatedAt: '2026-12-23T00:00:00.000Z',
    scope,
    ids: [id],
    summary: { scope },
    denominations: { [id]: { name: 'Test body', rows } },
  };
}

function row({ qid = 'Q_01', current = {}, proposed = null, descriptions, failed = [] }) {
  const cur = {
    qid,
    missing: false,
    certainty: 'Leaning',
    tolerance: 'Discerning',
    opts: ['Q_01_A01'],
    answer_text: 'Option one',
    sources: [S1],
    rationale: '',
    ...current,
  };
  return { qid, failed, current: cur, proposed, descriptions };
}

test('groupIds splits into consecutive chunks and rejects invalid sizes', () => {
  const ids = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'];
  assert.deepEqual(groupIds(ids, 4), [['D1', 'D2', 'D3', 'D4'], ['D5', 'D6', 'D7', 'D8'], ['D9']]);
  assert.deepEqual(groupIds(ids, 2), [['D1', 'D2'], ['D3', 'D4'], ['D5', 'D6'], ['D7', 'D8'], ['D9']]);
  assert.deepEqual(groupIds(ids, 20), [ids]);
  assert.deepEqual(groupIds([], 3), []);
  for (const bad of [0, -1, 1.5, 'x', undefined, null]) {
    assert.throws(() => groupIds(ids, bad), /group size/);
  }
});

test('buildApplyPlan: content fix patches the answer and updates the source description', () => {
  const r = report([
    row({
      current: { sources: [S1] },
      failed: ['F', 'C'],
      proposed: {
        opts: ['Q_01_A02'],
        answer_text: 'Option two',
        certainty: 'Pretty Sure',
        tolerance: 'Discerning',
        why: 'Better supported by the cited passage.',
        sources: [{ ...S1, description: DESC_A }],
      },
      descriptions: [{ sid: 'S1', description: DESC_A, kept: false }],
    }),
  ]);
  const plan = buildApplyPlan(r, new Map([['DENOM_016|Q_01', [source(10, S1)]]]));
  assert.deepEqual(plan.answerPatches, [
    {
      id: 'DENOM_016',
      answers: [{ question_id: 'Q_01', answer_text: 'Option two', certainty: 'Pretty Sure', tolerance: 'Discerning', option_ids: ['Q_01_A02'] }],
    },
  ]);
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.refs[0].description, DESC_A);
  assert.equal(plan.refs[0].citation_text, S1.citation_text);
  assert.equal(plan.refs[0].url, S1.url);
  assert.equal(plan.refs[0].retrieved_at, '2026-01-01');
  assert.equal(plan.refs[0].row_id, 'DENOM_016|Q_01');
  assert.equal(plan.refs[0].is_inferred, false);
  assert.deepEqual(plan.deleteIds, []);
  assert.deepEqual(plan.summary, { answerPatches: 1, answers: 1, refs: 1, inserts: 0, updates: 1, deletes: 0 });
});

test('buildApplyPlan: source replacement inserts the new ref and deletes the old one, no answer patch', () => {
  const r = report([
    row({
      failed: ['R'],
      proposed: {
        opts: ['Q_01_A01'],
        answer_text: 'Option one',
        certainty: 'Leaning',
        tolerance: 'Discerning',
        why: 'Irenaeus is the better witness here.',
        sources: [{ ...S2, description: DESC_B }],
      },
      descriptions: [{ sid: 'S2', description: DESC_B, kept: false }],
    }),
  ]);
  const plan = buildApplyPlan(r, { 'DENOM_016|Q_01': [source(10, S1)] });
  assert.deepEqual(plan.answerPatches, []);
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.refs[0].citation_text, S2.citation_text);
  assert.equal(plan.refs[0].source_strength, 'primary');
  assert.equal(plan.refs[0].is_inferred, false);
  assert.deepEqual(plan.deleteIds, [10]);
  assert.deepEqual(plan.summary, { answerPatches: 0, answers: 0, refs: 1, inserts: 1, updates: 0, deletes: 1 });
});

test('buildApplyPlan: inferred sources are written without a URL', () => {
  const inferred = { sid: 'inferred', citation_text: DESC_C, description: DESC_C, url: '', is_inferred: true, source_strength: 'inferred' };
  const r = report([
    row({
      current: { opts: ['Q_01_A01'], answer_text: 'Option one', sources: [] },
      failed: ['R'],
      proposed: { opts: ['Q_01_A01'], answer_text: 'Option one', certainty: 'Leaning', tolerance: 'Discerning', why: 'Context implies it.', sources: [inferred] },
      descriptions: [{ sid: 'inferred', description: DESC_C, kept: false }],
    }),
  ]);
  const plan = buildApplyPlan(r, {});
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.refs[0].is_inferred, true);
  assert.equal(plan.refs[0].url, '');
  assert.equal(plan.refs[0].source_strength, 'inferred');
  assert.equal(plan.refs[0].citation_text, DESC_C);
  assert.deepEqual(plan.deleteIds, []);
});

test('buildApplyPlan: silence fix keeps the judgement pair and drops the sources', () => {
  const r = report([
    row({
      failed: ['Z'],
      proposed: { opts: [], answer_text: '', certainty: 'Not Sure', tolerance: 'Discerning', why: 'Held in tension without a ruling.', sources: [] },
      descriptions: [],
    }),
  ]);
  const plan = buildApplyPlan(r, { 'DENOM_016|Q_01': [source(10, S1)] });
  assert.deepEqual(plan.answerPatches, [
    { id: 'DENOM_016', answers: [{ question_id: 'Q_01', answer_text: '', certainty: 'Not Sure', tolerance: 'Discerning', option_ids: [] }] },
  ]);
  assert.deepEqual(plan.refs, []);
  assert.deepEqual(plan.deleteIds, [10]);
  assert.deepEqual(plan.summary, { answerPatches: 1, answers: 1, refs: 0, inserts: 0, updates: 0, deletes: 1 });
});

test('buildApplyPlan: only changed descriptions are written; an unchanged row is a no-op', () => {
  const stored = [source(1, S1, ''), source(2, S2, DESC_B)];
  const r = report([
    row({
      current: { sources: [S1, S2] },
      descriptions: [
        { sid: 'S1', description: DESC_A, kept: false },
        { sid: 'S2', description: DESC_B, kept: true },
      ],
    }),
  ]);
  const plan = buildApplyPlan(r, { 'DENOM_016|Q_01': stored });
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.refs[0].description, DESC_A);
  assert.equal(plan.refs[0].citation_text, S1.citation_text);
  assert.deepEqual(plan.deleteIds, []);
  assert.deepEqual(plan.answerPatches, []);

  const unchanged = report([
    row({
      current: { sources: [S1, S2] },
      descriptions: [
        { sid: 'S1', description: DESC_A, kept: true },
        { sid: 'S2', description: DESC_B, kept: true },
      ],
    }),
  ]);
  const noop = buildApplyPlan(unchanged, { 'DENOM_016|Q_01': [source(1, S1, DESC_A), source(2, S2, DESC_B)] });
  assert.deepEqual(noop.summary, { answerPatches: 0, answers: 0, refs: 0, inserts: 0, updates: 0, deletes: 0 });
  assert.deepEqual(noop.refs, []);
  assert.deepEqual(noop.deleteIds, []);
});

test('buildApplyPlan: a kept identity is not duplicated; only extra stored refs are deleted', () => {
  const stored = [source(1, S1, DESC_A), source(2, S1, DESC_A), source(3, S2, '')];
  const r = report([
    row({
      current: { sources: [S1] },
      descriptions: [{ sid: 'S1', description: DESC_A, kept: true }],
    }),
  ]);
  const plan = buildApplyPlan(r, { 'DENOM_016|Q_01': stored });
  assert.deepEqual(plan.refs, []);
  assert.deepEqual(plan.deleteIds, [2, 3]);
});

test('buildApplyPlan: invalid descriptions and misaligned reports are rejected', () => {
  const short = report([
    row({ descriptions: [{ sid: 'S1', description: 'too short', kept: false }] }),
  ]);
  assert.throws(() => buildApplyPlan(short, {}), /invalid description for DENOM_016 Q_01/);
  const misaligned = report([row({ descriptions: [] })]);
  assert.throws(() => buildApplyPlan(misaligned, {}), /1 description\(s\) for 2 source\(s\)|0 description\(s\) for 1 source\(s\)/);
});

test('buildApplyPlan: changes inside one denomination become one PATCH with only changed rows', () => {
  const r = report([
    row({
      qid: 'Q_01',
      failed: ['C'],
      proposed: { opts: ['Q_01_A01'], answer_text: 'Option one', certainty: 'Pretty Sure', tolerance: 'Discerning', why: '', sources: [{ ...S1, description: DESC_A }] },
      descriptions: [{ sid: 'S1', description: DESC_A, kept: false }],
    }),
    row({
      qid: 'Q_02',
      current: { opts: ['Q_02_A01'], answer_text: 'Other option', sources: [S1] },
      proposed: { opts: ['Q_02_A01'], answer_text: 'Other option', certainty: 'Leaning', tolerance: 'Discerning', why: '', sources: [{ ...S1, description: DESC_A }] },
      descriptions: [{ sid: 'S1', description: DESC_A, kept: true }],
    }),
  ]);
  const stored = new Map([
    ['DENOM_016|Q_01', [source(1, S1, '')]],
    ['DENOM_016|Q_02', [source(2, S1, DESC_A)]],
  ]);
  const plan = buildApplyPlan(r, stored);
  assert.equal(plan.answerPatches.length, 1);
  assert.deepEqual(plan.answerPatches[0].answers.map((a) => a.question_id), ['Q_01']);
  assert.equal(plan.answerPatches[0].answers[0].certainty, 'Pretty Sure');
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.deleteIds.length, 0);
  assert.equal(plan.summary.answers, 1);
  assert.equal(plan.summary.answerPatches, 1);
});

test('summarizeReport and formatSummary report counts per denomination and totals', () => {
  const r = {
    generatedAt: '2026-12-23T00:00:00.000Z',
    scope: 'quick',
    ids: ['DENOM_016', 'DENOM_017'],
    denominations: {
      DENOM_016: {
        name: 'Basilideans',
        rows: [
          { qid: 'Q_01', failed: [], proposed: null, descriptions: [{ kept: true }, { kept: true }] },
          { qid: 'Q_02', failed: ['F', 'C'], proposed: { opts: [] }, descriptions: [{ kept: false }] },
        ],
      },
      DENOM_017: {
        name: 'Valentinians',
        rows: [{ qid: 'Q_01', failed: ['R'], proposed: { opts: [] }, descriptions: [{ kept: false }] }],
      },
    },
  };
  const s = summarizeReport(r);
  assert.equal(s.totals.denominations, 2);
  assert.equal(s.totals.rows, 3);
  assert.equal(s.totals.passAll, 1);
  assert.equal(s.totals.flagged, 2);
  assert.deepEqual(s.totals.flags, { F: 1, S: 0, Z: 0, C: 1, I: 0, R: 1 });
  assert.equal(s.totals.descriptions, 4);
  assert.equal(s.totals.descriptionsNew, 2);
  assert.equal(s.totals.contentChanges, 2);
  assert.equal(s.denominations[0].name, 'Basilideans');
  const text = formatSummary([r]);
  assert.match(text, /\[quick\] 2 denomination\(s\), 3 rows: pass 1, flagged 2 \(F=1 C=1 R=1\); descriptions new 2\/4; fixes 2/);
  assert.match(text, /  DENOM_016 Basilideans: 2 rows \| pass 1 flagged 1 \(F=1 C=1\) \| desc new 1\/3 \| fixes 1/);
  assert.match(text, /  DENOM_017 Valentinians: 1 rows \| pass 0 flagged 1 \(R=1\) \| desc new 1\/1 \| fixes 1/);
});

test('storedSourcesCompatible: accepts untouched, applied and interrupted source states only', () => {
  const pass = row({ current: { sources: [S1] } });
  assert.equal(storedSourcesCompatible(pass, [source(1, S1)]), true);
  // A pass row never accepts a different or duplicated stored source list.
  assert.equal(storedSourcesCompatible(pass, [source(1, S2)]), false);
  assert.equal(storedSourcesCompatible(pass, [source(1, S1), source(2, S1)]), false);
  assert.equal(storedSourcesCompatible(pass, []), false);

  const replaced = row({
    current: { sources: [S1] },
    failed: ['R'],
    proposed: { opts: ['Q_01_A01'], answer_text: 'Option one', certainty: 'Leaning', tolerance: 'Discerning', why: '', sources: [S2] },
  });
  // Untouched, already applied, or interrupted between upsert and delete.
  assert.equal(storedSourcesCompatible(replaced, [source(1, S1)]), true);
  assert.equal(storedSourcesCompatible(replaced, [source(2, S2)]), true);
  assert.equal(storedSourcesCompatible(replaced, [source(1, S1), source(2, S2)]), true);
  // Any other external edit invalidates the report.
  assert.equal(storedSourcesCompatible(replaced, []), false);
  assert.equal(storedSourcesCompatible(replaced, [source(1, S1), source(2, S2), source(3, S2)]), false);
});
