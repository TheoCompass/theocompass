import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  auditQuickRows,
  buildApplyPlan,
  buildReviewPrompt,
  formatSummary,
  groupIds,
  scopeQuestions,
  storedSourcesCompatible,
  summarizeReport,
  validateReviewReply,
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
          {
            qid: 'Q_01',
            failed: [],
            proposed: null,
            descriptions: [{ kept: true }, { kept: true }],
            audit: { dispositions: { Q_01_A01: { status: 'held' }, Q_01_A02: { status: 'tolerated' } }, basis: { Q_01_A01: 'Teaching.' } },
          },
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
  assert.equal(s.totals.auditedRows, 1);
  assert.equal(s.totals.dispositions.held, 1);
  assert.equal(s.totals.dispositions.tolerated, 1);
  assert.equal(s.denominations[0].name, 'Basilideans');
  const text = formatSummary([r]);
  assert.match(text, /\[quick\] 2 denomination\(s\), 3 rows: pass 1, flagged 2 \(F=1 C=1 R=1\); descriptions new 2\/4; fixes 2/);
  assert.match(text, /  DENOM_016 Basilideans: 2 rows \| pass 1 flagged 1 \(F=1 C=1\) \| desc new 1\/3 \| fixes 1/);
  assert.match(text, /  DENOM_017 Valentinians: 1 rows \| pass 0 flagged 1 \(R=1\) \| desc new 1\/1 \| fixes 1/);
  assert.match(text, /DENOM_016 Basilideans:.*\| audit held=1 permitted=0 tolerated=1 excluded=0 not_plausible=0/);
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

/* ---------------------------------------------------- absent rows (legacy gaps) */

function reviewData() {
  const options = [
    { id: 'Q_01_A01', answer_text: 'Option one' },
    { id: 'Q_01_A02', answer_text: 'Option two' },
  ];
  return {
    questions: [{ id: 'Q_01', text: 'Question one?', options }],
    denominations: {
      DENOM_016: {
        id: 'DENOM_016',
        name: 'Test body',
        family: 'Test family',
        founded_year: '1900',
        region_origin: 'Testland',
        description: 'A test body used only by unit tests.',
        scope: 'quick',
        pack: {
          catalogue: new Map([['S1', { id: 'S1', strength: 'primary', citation: S1.citation_text, authoritativeFor: 'Says things', url: S1.url }]]),
          ledger: new Map(),
        },
        rows: [{ qid: 'Q_01', missing: true, certainty: '', tolerance: '', opts: [], answer_text: '', sources: [], rationale: '', packSources: [], inference: '' }],
      },
    },
  };
}

test('validateReviewReply: an absent row can be edited (filled) as a stance with a full fix', () => {
  const data = reviewData();
  const audit = {
    dispositions: {
      Q_01_A01: { status: 'tolerated', reason: 'Allowed only as a borderline opinion.', source: 'S1' },
      Q_01_A02: { status: 'held', reason: 'The body itself teaches this stance.' },
    },
    basis: { Q_01_A02: 'Received teaching of the body.' },
  };
  const reply = {
    DENOM_016: [['Q_01', 'FSZCIR', null, { opts: ['Q_01_A02'], certainty: 'L', tolerance: 'D', why: 'Context and practice imply this stance.', sources: [['inferred', DESC_C]] }, audit]],
  };
  const v = validateReviewReply(reply, ['DENOM_016'], data);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  const r = v.parsed.DENOM_016[0];
  assert.deepEqual(r.audit, audit);
  assert.equal(r.current.missing, true);
  assert.equal(r.proposed.answer_text, 'Option two');
  assert.equal(r.proposed.certainty, 'Leaning');
  assert.equal(r.proposed.tolerance, 'Discerning');
  assert.equal(r.proposed.sources[0].is_inferred, true);
  assert.equal(r.proposed.sources[0].citation_text, DESC_C);
  assert.equal(r.descriptions[0].description, DESC_C);
  assert.equal(r.failed.length, 6);

  const rep = report([r]);
  const plan = buildApplyPlan(rep, new Map());
  assert.deepEqual(plan.answerPatches, [
    { id: 'DENOM_016', answers: [{ question_id: 'Q_01', answer_text: 'Option two', certainty: 'Leaning', tolerance: 'Discerning', option_ids: ['Q_01_A02'] }] },
  ]);
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.refs[0].row_id, 'DENOM_016|Q_01');
  assert.equal(plan.refs[0].is_inferred, true);
  assert.equal(plan.refs[0].citation_text, DESC_C);
  assert.deepEqual(plan.deleteIds, []);
  assert.equal(plan.summary.answers, 1);

  const text = formatSummary([rep]);
  assert.match(text, /fixes 1; filled 1 absent row\(s\)/);
});

test('validateReviewReply: an absent row can be filled as an explicit, sourced silence', () => {
  const data = reviewData();
  const reply = {
    DENOM_016: [['Q_01', 'FSZCIR', null, { opts: [], certainty: 'N', tolerance: 'D', why: 'The question does not apply to this body.', sources: [['inferred', DESC_C]] }, null]],
  };
  const v = validateReviewReply(reply, ['DENOM_016'], data);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  const r = v.parsed.DENOM_016[0];
  assert.deepEqual(r.proposed.opts, []);
  assert.equal(r.proposed.answer_text, '');
  assert.equal(r.proposed.certainty, 'Not Sure');
  assert.equal(r.proposed.tolerance, 'Discerning');
  assert.equal(r.proposed.sources.length, 1);
  assert.equal(r.proposed.sources[0].description, DESC_C);

  const plan = buildApplyPlan(report([r]), new Map());
  assert.deepEqual(plan.answerPatches, [
    { id: 'DENOM_016', answers: [{ question_id: 'Q_01', answer_text: '', certainty: 'Not Sure', tolerance: 'Discerning', option_ids: [] }] },
  ]);
  assert.equal(plan.refs.length, 1);
  assert.equal(plan.summary.inserts, 1);
});

test('validateReviewReply: absent rows need the full edit/fill fix and sourced silence', () => {
  const data = reviewData();
  const call = (row) => validateReviewReply({ DENOM_016: [row] }, ['DENOM_016'], data);
  const noFix = call(['Q_01', '......', null, null, null]);
  assert.equal(noFix.ok, false);
  assert.match(noFix.errors.join('\n'), /requires flags "FSZCIR"/);
  const noWhy = call(['Q_01', 'FSZCIR', null, { opts: ['Q_01_A01'], certainty: 'L', tolerance: 'D', sources: [['S1', DESC_A]] }, null]);
  assert.equal(noWhy.ok, false);
  assert.match(noWhy.errors.join('\n'), /fix\.why/);
  const noSources = call(['Q_01', 'FSZCIR', null, { opts: [], certainty: 'N', tolerance: 'D', why: 'Held in tension without a ruling.', sources: [] }, null]);
  assert.equal(noSources.ok, false);
  assert.match(noSources.errors.join('\n'), /silence needs at least one source/);
  const noDescriptionsNull = call(['Q_01', 'FSZCIR', ['desc'], { opts: ['Q_01_A01'], certainty: 'L', tolerance: 'D', why: 'Implied by practice.', sources: [['inferred', DESC_C]] }, null]);
  assert.equal(noDescriptionsNull.ok, false);
  assert.match(noDescriptionsNull.errors.join('\n'), /descriptions must be null/);
  const noAudit = call(['Q_01', 'FSZCIR', null, { opts: ['Q_01_A01'], certainty: 'L', tolerance: 'D', why: 'Implied by practice.', sources: [['inferred', DESC_C]] }]);
  assert.equal(noAudit.ok, false);
  assert.match(noAudit.errors.join('\n'), /expected \[QID, flags, descriptions, fix, audit\]/);
});

test('validateReviewReply: permitted counts as held for opts; tolerated does not', () => {
  const data = reviewData();
  const call = (fix, audit) => validateReviewReply({ DENOM_016: [['Q_01', 'FSZCIR', null, fix, audit]] }, ['DENOM_016'], data);
  const fix = { opts: ['Q_01_A01', 'Q_01_A02'], certainty: 'L', tolerance: 'D', why: 'The body holds one view and permits the other.', sources: [['inferred', DESC_C]] };
  const goodAudit = {
    dispositions: {
      Q_01_A01: { status: 'held', reason: 'The body teaches this.' },
      Q_01_A02: { status: 'permitted', reason: 'An approved school, fully orthodox.', source: 'S1' },
    },
    basis: { Q_01_A01: 'Defined teaching.', Q_01_A02: 'Approved school.' },
  };
  const v = call(fix, goodAudit);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.deepEqual(v.parsed.DENOM_016[0].proposed.opts, ['Q_01_A01', 'Q_01_A02']);

  const toleratedSelected = call(fix, {
    dispositions: {
      Q_01_A01: { status: 'held', reason: 'The body teaches this.' },
      Q_01_A02: { status: 'tolerated', reason: 'Only a borderline allowance.', source: 'S1' },
    },
    basis: { Q_01_A01: 'Defined teaching.', Q_01_A02: 'Temporary allowance.' },
  });
  assert.equal(toleratedSelected.ok, false);
  assert.match(toleratedSelected.errors.join('\n'), /opts contains Q_01_A02 but its disposition is not held\/permitted/);

  const permittedMissing = call({ ...fix, opts: ['Q_01_A01'] }, goodAudit);
  assert.equal(permittedMissing.ok, false);
  assert.match(permittedMissing.errors.join('\n'), /Q_01_A02 is disposed held\/permitted but is not in opts/);

  const noSource = call(fix, {
    dispositions: {
      Q_01_A01: { status: 'held', reason: 'The body teaches this.' },
      Q_01_A02: { status: 'permitted', reason: 'An approved school.' },
    },
    basis: { Q_01_A01: 'Defined teaching.', Q_01_A02: 'Approved school.' },
  });
  assert.equal(noSource.ok, false);
  assert.match(noSource.errors.join('\n'), /requires source/);

  const noBasis = call(fix, {
    dispositions: goodAudit.dispositions,
    basis: { Q_01_A01: 'Defined teaching.' },
  });
  assert.equal(noBasis.ok, false);
  assert.match(noBasis.errors.join('\n'), /audit\.basis missing authority note for selected option Q_01_A02/);

  const incomplete = call(fix, { dispositions: { Q_01_A01: goodAudit.dispositions.Q_01_A01 }, basis: goodAudit.basis });
  assert.equal(incomplete.ok, false);
  assert.match(incomplete.errors.join('\n'), /audit\.dispositions missing option Q_01_A02/);
});

test('buildReviewPrompt: absent rows are marked as legacy gaps to fill by editing, not silence', () => {
  const data = reviewData();
  data.denominations.DENOM_016.siblings = new Map([['Q_01', [{ id: 'DENOM_017', opts: ['Q_01_A01', 'Q_01_A02'] }]]]);
  const text = buildReviewPrompt(['DENOM_016'], 'quick', data);
  assert.match(text, /MISSING ANSWER ROW \(absent from data, NOT silence\)/);
  assert.match(text, /Absent rows — incomplete legacy data, never silence/);
  assert.match(text, /flags must be "FSZCIR"/);
  assert.match(text, /sibling\/rite precedents in Test family: DENOM_017=Q_01_A01\+Q_01_A02/);
  assert.match(text, /Rows are 5 elements: \[QID, flags, descriptions, fix, audit\]/);
  assert.match(text, /Permitted counts as held; tolerated does not/);
  assert.match(text, /status permitted — fully orthodox and safe to hold/);
});

test('scopeQuestions: refuses a scope whose questions have no answer options yet', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    create table questions (id text, full_text text, include_quick integer, include_standard integer, include_deep integer,
      display_order_quick integer, display_order_standard integer, display_order_deep integer);
    create table answer_options (id text, question_id text, answer_text text);
  `);
  db.exec(`
    insert into questions values ('Q_01', 'Question one', 1, 1, 1, 1, 1, 1);
    insert into questions values ('Q_02', 'Question two', 0, 1, 1, null, 2, 2);
    insert into answer_options values ('Q_01_A01', 'Q_01', 'Option one');
  `);
  assert.deepEqual(scopeQuestions(db, 'quick').map((q) => q.id), ['Q_01']);
  assert.throws(() => scopeQuestions(db, 'standard-extra'), /no answer options yet \(Q_02\); author their options/);
  assert.throws(() => scopeQuestions(db, 'standard'), /1 in-scope question\(s\) have no answer options yet/);
  assert.throws(() => scopeQuestions(db, 'deep'), /1 in-scope question\(s\) have no answer options yet/);
});

test('auditQuickRows: flags single-option weak evidence and same-family sibling splits', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    create table questions (id text, full_text text, include_quick integer, display_order_quick integer);
    create table answer_options (id text, question_id text, answer_text text);
    create table denominations (id text, name text, family text);
    create table denomination_answers (denomination_id text, question_id text, certainty text, tolerance text);
    create table denomination_selected_options (denomination_id text, question_id text, answer_option_id text, answer_option_ids text, answer_text text);
    create table source_refs (id integer primary key, table_name text, row_id text, field_name text, citation_text text, description text, url text, is_inferred integer, source_strength text);
  `);
  db.exec(`
    insert into questions values ('Q1', 'Question one?', 1, 1);
    insert into answer_options values ('Q1_A01', 'Q1', 'Option one'), ('Q1_A02', 'Q1', 'Option two');
    insert into denominations values ('D1', 'Body one', 'Test family'), ('D2', 'Body two', 'Test family');
    insert into denomination_answers values ('D1', 'Q1', 'Leaning', 'Discerning'), ('D2', 'Q1', 'Leaning', 'Discerning');
    insert into denomination_selected_options values
      ('D1', 'Q1', 'Q1_A01', '["Q1_A01"]', 'Option one'),
      ('D2', 'Q1', null, '["Q1_A01","Q1_A02"]', 'Option one, Option two');
    insert into source_refs values
      (1, 'denomination_answers', 'D1|Q1', 'answer', 'One document', 'Description', 'https://example.org/1', 0, 'secondary'),
      (2, 'denomination_answers', 'D2|Q1', 'answer', 'Document A', 'Description', 'https://example.org/a', 0, 'secondary'),
      (3, 'denomination_answers', 'D2|Q1', 'answer', 'Document B', 'Description', 'https://example.org/b', 0, 'secondary');
  `);
  const report = auditQuickRows(db);
  assert.equal(report.rows, 2);
  assert.equal(report.summary.byKind.weak_evidence, 1);
  assert.equal(report.summary.byKind.sibling_split, 1);
  const weak = report.issues.find((i) => i.kind === 'weak_evidence');
  assert.equal(weak.id, 'D1');
  assert.equal(weak.distinctDocuments, 1);
  const split = report.issues.find((i) => i.kind === 'sibling_split');
  assert.equal(split.id, 'D1');
  assert.deepEqual(split.siblings, [{ id: 'D2', opts: ['Q1_A01', 'Q1_A02'] }]);
  // A single-option row in a different family is not flagged by the sibling split check.
  db.exec("update denominations set family = 'Other family' where id = 'D2'");
  assert.equal(auditQuickRows(db).summary.byKind.sibling_split, 0);
});
