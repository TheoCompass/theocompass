import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';
import { planDenomination, sourceRowsFromItems } from '../lib/apply.js';
import { buildChecklistSpec } from '../lib/render.js';

const URL_SRC = { title: 'A public source', url: 'https://example.org/src' };
const INFERRED = { title: 'Inferred from early records', inferred: true };

function fakeContext() {
  const tools = new Map();
  plugin.apply({ tools: { register: (tool) => tools.set(tool.name, tool) } }, { baseUrl: 'http://api.test' });
  return tools;
}

test('sourceRowsFromItems maps question-content sources onto questions and answer_options rows', () => {
  const rows = sourceRowsFromItems('question-content', 'GOD_01', [
    { target: 'question:text', sources: [URL_SRC, 'Rule §2', { title: 'A doc with no link' }, INFERRED] },
    { target: 'option:GOD_01_A01:answer_text', sources: [URL_SRC] },
    { target: 'option:GOD_01_A01:description', sources: [{ title: 'The same link under another title', url: 'https://example.org/src' }] },
    { target: 'option:GOD_01_A02:theological_label', sources: [] },
  ]);
  assert.deepEqual(
    rows.map((r) => [r.table_name, r.row_id, r.field_name, r.citation_text, r.url, r.is_inferred]),
    [
      ['questions', 'GOD_01', null, 'A public source', 'https://example.org/src', 0],
      ['questions', 'GOD_01', null, 'Inferred from early records', null, 1],
      ['answer_options', 'GOD_01_A01', 'answer_text', 'A public source', 'https://example.org/src', 0],
      ['answer_options', 'GOD_01_A01', 'description', 'The same link under another title', 'https://example.org/src', 0],
    ],
  );
  for (const row of rows) assert.equal(row.retrieved_at, null);
});

test('sourceRowsFromItems maps an axis item onto the hidden weight and every scored option, not N/A scores', () => {
  const rows = sourceRowsFromItems('question-hidden', 'GOD_01', [
    {
      target: 'axis:Theol_Cons_Lib',
      sources: [URL_SRC, INFERRED],
      value: {
        hidden: 60,
        scoring: [
          { option_id: 'GOD_01_A01', score: 70 },
          { option_id: 'GOD_01_A02', score: 'N/A' },
        ],
      },
    },
  ]);
  assert.deepEqual(
    rows.map((r) => [r.table_name, r.row_id, r.field_name, r.url, r.is_inferred]),
    [
      ['hidden_dimensions', 'GOD_01', 'Theol_Cons_Lib', 'https://example.org/src', 0],
      ['answer_scoring', 'GOD_01_A01', 'Theol_Cons_Lib', 'https://example.org/src', 0],
      ['hidden_dimensions', 'GOD_01', 'Theol_Cons_Lib', null, 1],
      ['answer_scoring', 'GOD_01_A01', 'Theol_Cons_Lib', null, 1],
    ],
  );
});

test('sourceRowsFromItems maps denomination fields onto record rows and cites answers only', () => {
  const rows = sourceRowsFromItems('denomination-data', 'DENOM_001', [
    { target: 'denomination:founded_year', sources: [URL_SRC] },
    { target: 'denomination:description', sources: [INFERRED] },
    { target: 'denomination:not_a_field', sources: [URL_SRC] },
    // Rule-document title-only notes are working notes, not stored citations.
    { target: 'answer:CHR_19:answer_text', sources: [URL_SRC, 'Rule §3.3', { title: 'A doc with no link' }] },
    { target: 'answer:CHR_19:option_ids', sources: [{ title: 'Another title for the same option', url: 'https://example.org/src' }] },
    // Certainty and tolerance are judgments about the answer: never cited separately.
    { target: 'answer:GOD_01:certainty', sources: [URL_SRC] },
    { target: 'answer:GOD_01:tolerance', sources: [INFERRED] },
    { target: 'answer:GOD_01:bogus', sources: [URL_SRC] },
  ]);
  assert.deepEqual(
    rows.map((r) => [r.table_name, r.row_id, r.field_name, r.citation_text, r.is_inferred]),
    [
      ['denominations', 'DENOM_001', 'founded_year', 'A public source', 0],
      ['denominations', 'DENOM_001', 'description', 'Inferred from early records', 1],
      ['denomination_answers', 'DENOM_001|CHR_19', 'answer', 'A public source', 0],
      ['denomination_answers', 'DENOM_001|CHR_19', 'answer', 'Another title for the same option', 0],
    ],
  );
  // The plan builder refuses approved change items that try to cite a judgment field.
  const plan = planDenomination(
    'DENOM_001',
    {
      denomination: {},
      answers: [],
      questions: [{ id: 'GOD_01', options: [{ id: 'O1' }, { id: 'O2' }] }],
    },
    [
      { key: 'k1', target: 'answer:GOD_01:certainty', value: 'Certain', sources: [URL_SRC] },
      { key: 'k2', target: 'answer:GOD_01:tolerance', value: 'Discerning', sources: [INFERRED] },
    ],
  );
  assert.equal(plan.ok, false);
  assert.equal(plan.errors.length, 2);
  assert.match(plan.errors[0].message, /certainty for GOD_01 carries sources/);
  assert.match(plan.errors[1].message, /tolerance for GOD_01 carries sources/);
});

test('a checklist accepts an inferred source without a URL and rejects one that carries a URL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-sources-'));
  const tools = fakeContext();
  const exec = { agent: { session: { header: { cwd: dir } } } };
  try {
    await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    const item = (sources) => ({
      key: 'question.text',
      target: 'question:text',
      label: 'Question wording',
      before: 'What is God?',
      value: 'What is God like?',
      rationale: 'Plain wording.',
      score: 5,
      sources,
    });
    const saved = await tools.get('tc_authoring_checklist_save').execute(
      { taskKey: 'question-content:GOD_01', items: [item([INFERRED])] },
      exec,
    );
    assert.equal(saved.ok, true);
    const got = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.deepEqual(got.review.items[0].sources, [INFERRED]);

    await assert.rejects(
      () =>
        tools.get('tc_authoring_checklist_save').execute(
          {
            taskKey: 'question-content:GOD_01',
            items: [item([{ title: 'Inferred with a link', inferred: true, url: 'https://example.org/x' }])],
          },
          exec,
        ),
      /sources must be/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the rendered checklist marks an inferred source as inferred', () => {
  const review = {
    taskKey: 'question-content:GOD_01',
    id: 'GOD_01',
    phase: 'question-content',
    note: '',
    items: [
      {
        key: 'question.text',
        target: 'question:text',
        label: 'Question wording',
        kind: 'change',
        before: 'What is God?',
        value: 'What is God like?',
        rationale: 'Plain wording.',
        score: 9,
        sources: [URL_SRC, INFERRED],
        decision: 'pending',
        appliedAt: null,
        comment: '',
      },
    ],
  };
  const text = JSON.stringify(buildChecklistSpec(review, { submit: true }));
  assert.ok(text.includes('Inferred from early records (inferred)'));
  assert.ok(text.includes('A public source (https://example.org/src)'));
});

test('planSourceRequests replaces a stored inferred note with the pack source and deletes the stale row', async () => {
  const { planSourceRequests } = await import('../lib/execute.js');
  const calls = [];
  const storedRef = {
    id: 7, table_name: 'denomination_answers', row_id: 'DENOM_1|GOD_01', field_name: 'answer',
    citation_text: 'An old inferred explanation', url: null, is_inferred: 1, source_strength: 'inferred',
  };
  const client = {
    async request(method, path, body) {
      calls.push({ method, path, body });
      if (method === 'GET') return { ok: true, status: 200, body: { refs: [storedRef] } };
      return { ok: true, status: 200, body: {} };
    },
  };
  const review = { phase: 'denomination-data', id: 'DENOM_1' };
  const items = [{
    target: 'answer:GOD_01:answer_text',
    sources: [{ title: 'Irenaeus, Against Heresies I.25', url: 'https://example.org/ah', strength: 'primary' }],
  }];
  const plan = await planSourceRequests(client, review, items);
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.requests.map((r) => r.method), ['POST', 'DELETE']);
  assert.equal(plan.requests[0].path, '/api/admin/source-refs/bulk');
  assert.equal(plan.requests[0].body.refs.length, 1);
  assert.equal(plan.requests[0].body.refs[0].is_inferred, 0);
  assert.equal(plan.requests[0].body.refs[0].citation_text, 'Irenaeus, Against Heresies I.25');
  assert.equal(plan.requests[0].body.refs[0].url, 'https://example.org/ah');
  assert.equal(plan.requests[0].body.refs[0].source_strength, 'primary');
  assert.equal(plan.requests[1].path, '/api/admin/source-refs/7');
  assert.equal(plan.requests[1].body, undefined);
  // Re-running after both writes: the source is stored, nothing remains to change.
  const calls2 = [];
  const storedReal = { id: 8, ...plan.requests[0].body.refs[0] };
  const client2 = {
    async request(method, path) {
      calls2.push({ method, path });
      if (method === 'GET') return { ok: true, status: 200, body: { refs: [storedReal] } };
      return { ok: true, status: 200, body: {} };
    },
  };
  const plan2 = await planSourceRequests(client2, review, items);
  assert.equal(plan2.ok, true);
  assert.deepEqual(plan2.requests, []);
  assert.deepEqual(calls2.map((c) => c.method), ['GET']);
});
