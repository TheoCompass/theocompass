import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';

const ALPHA = {
  id: 'GOD_01',
  full_text: 'Which statement best describes your understanding of the Godhead?',
  options: [
    { id: 'GOD_01_A01', answer_text: 'One God in three persons', theological_label: 'Trinitarian', description: 'desc A01' },
    { id: 'GOD_01_A02', answer_text: 'One God in three modes', theological_label: 'Modalist', description: 'desc A02' },
  ],
};

/** Build a fake harness context capturing registered tools. */
function fakeContext(config = { baseUrl: 'http://api.test' }) {
  const tools = new Map();
  plugin.apply({ tools: { register: (tool) => tools.set(tool.name, tool) } }, config);
  return tools;
}

function makeExec(cwd) {
  return { agent: { session: { header: { cwd } } } };
}

function jsonResponse(body) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

test('plugin registers the authoring and batch tools', () => {
  const tools = fakeContext();
  assert.deepEqual([...tools.keys()], [
    'tc_authoring_begin',
    'tc_authoring_checklist_save',
    'tc_authoring_checklist_get',
    'tc_authoring_checklist_decide',
    'tc_authoring_apply',
    'tc_authoring_context',
    'tc_authoring_apply_batch',
    'tc_authoring_export',
    'tc_authoring_batch_begin',
    'tc_authoring_batch_mark',
    'tc_authoring_batch_get',
    'tc_authoring_batch_decide',
  ]);
});

test('begin -> save -> decide -> apply end to end (only implement items are written)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-authoring-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const target = String(url);
    calls.push({ url: target, method, body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers });
    if (target.includes('/api/admin/source-refs')) {
      return jsonResponse({ ok: true, refs: method === 'GET' ? [] : [{ id: 1 }] });
    }
    return jsonResponse({ ok: true, record: { ...ALPHA } });
  };
  try {
    const begun = await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    assert.equal(begun.created, true);
    assert.equal(begun.taskKey, 'question-content:GOD_01');
    assert.equal(begun.review.items.length, 0);
    const file = join(dir, '.theocompass', 'authoring', 'question-content_GOD_01.json');
    assert.equal(JSON.parse(await readFile(file, 'utf8')).taskKey, 'question-content:GOD_01');

    const again = await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    assert.equal(again.created, false);

    // Complete checklist for the question: wording + all three fields of both options.
    const contentItems = [
      {
        key: 'question.text',
        target: 'question:text',
        label: 'Question wording',
        before: ALPHA.full_text,
        value: 'Which statement best describes your understanding of God?',
        rationale: 'Godhead is a technical word.', score: 5,
        sources: [{ title: 'Rule §1', url: 'https://example.org/rules' }],
      },
      {
        key: 'GOD_01_A01.answer_text',
        target: 'option:GOD_01_A01:answer_text',
        label: 'Option A01 — answer text',
        before: 'One God in three persons',
        value: 'One God, three co-equal persons',
        rationale: 'Sharper wording, same doctrine.', score: 5,
        sources: [{ title: 'Rule §1', url: 'https://example.org/rules' }],
      },
      {
        key: 'GOD_01_A01.description',
        target: 'option:GOD_01_A01:description',
        label: 'Option A01 — description',
        before: 'desc A01',
        value: 'desc A01',
        rationale: 'Fits the rules; kept as is.', score: 5,
      },
      {
        key: 'GOD_01_A01.theological_label',
        target: 'option:GOD_01_A01:theological_label',
        label: 'Option A01 — label',
        before: 'Trinitarian',
        value: 'Trinitarian (Nicene)',
        rationale: 'More specific.', score: 5,
        sources: [],
      },
      {
        key: 'GOD_01_A02.answer_text',
        target: 'option:GOD_01_A02:answer_text',
        label: 'Option A02 — answer text',
        before: 'One God in three modes',
        value: 'One God in three modes',
        rationale: 'Fits the rules; kept as is.', score: 5,
      },
      {
        key: 'GOD_01_A02.description',
        target: 'option:GOD_01_A02:description',
        label: 'Option A02 — description',
        before: 'desc A02',
        value: 'Not approved description',
        rationale: 'Tone.', score: 5,
        sources: ['House style'],
      },
      {
        key: 'GOD_01_A02.theological_label',
        target: 'option:GOD_01_A02:theological_label',
        label: 'Option A02 — label',
        before: 'Modalist',
        value: 'Modalist',
        rationale: 'Fits the rules; kept as is.', score: 5,
      },
    ];
    const saved = await tools.get('tc_authoring_checklist_save').execute(
      { taskKey: 'question-content:GOD_01', items: contentItems },
      exec,
    );
    // The save result is slim: no review echo; read it back when needed.
    assert.equal(saved.review, undefined);
    assert.equal(saved.ok, true);
    assert.deepEqual(saved.warnings, []);
    const savedView = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.equal(savedView.review.items.length, 7);
    assert.deepEqual(savedView.review.items.map((i) => i.decision), Array(7).fill('pending'));
    assert.deepEqual(savedView.review.items.map((i) => i.kind), ['change', 'change', 'keep', 'change', 'keep', 'change', 'keep']);
    assert.equal(savedView.review.items[1].sources[0].url, 'https://example.org/rules');

    const decided = await tools.get('tc_authoring_checklist_decide').execute(
      {
        taskKey: 'question-content:GOD_01',
        decisions: {
          'question.text': 'implement',
          'GOD_01_A01.answer_text': 'implement',
          'GOD_01_A01.description': 'implement',
          'GOD_01_A01.theological_label': 'not_implement',
          'GOD_01_A02.answer_text': 'implement',
          'GOD_01_A02.description': 'not_implement',
        },
      },
      exec,
    );
    assert.deepEqual(
      decided.review.items.map((i) => i.decision),
      ['implement', 'implement', 'implement', 'not_implement', 'implement', 'not_implement', 'implement'],
    );
    // The untouched keep item was deterministic-clean and listed, so submitting
    // auto-approved it; it is marked as automatic and is never sent as a change.
    assert.equal(decided.review.items[6].auto, true);

    // Missing admin code is a clear error and changes nothing.
    delete process.env.THEOCOMPASS_ADMIN_CODE;
    await assert.rejects(
      () => tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:GOD_01' }, exec),
      /THEOCOMPASS_ADMIN_CODE/,
    );
    assert.equal(calls.length, 0);
    process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';

    const dry = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:GOD_01', dryRun: true }, exec);
    assert.equal(dry.ok, true);
    assert.equal(dry.dryRun, true);
    // Approved items are listed, including keep items (whose value equals the
    // current record, so keeping them changes nothing in the payload).
    assert.deepEqual(dry.applied, ['question.text', 'GOD_01_A01.answer_text', 'GOD_01_A01.description', 'GOD_01_A02.answer_text', 'GOD_01_A02.theological_label']);
    // The dry run now lists the data write followed by the citation writes
    // carried by the approved items' http(s) sources.
    assert.ok(Array.isArray(dry.request));
    assert.equal(dry.request[0].method, 'PATCH');
    assert.equal(dry.request[0].path, '/api/admin/questions/GOD_01');
    assert.equal(dry.request[0].body.full_text, 'Which statement best describes your understanding of God?');
    assert.equal(dry.request[0].body.options[0].answer_text, 'One God, three co-equal persons');
    assert.equal(dry.request[0].body.options[0].description, 'desc A01');
    assert.equal(dry.request[0].body.options[0].theological_label, 'Trinitarian');
    assert.equal(dry.request[0].body.options[1].description, 'desc A02');
    const drySources = dry.request.slice(1);
    assert.equal(drySources.length, 1);
    assert.equal(drySources[0].method, 'POST');
    assert.equal(drySources[0].path, '/api/admin/source-refs/bulk');
    assert.deepEqual(
      drySources[0].body.refs.map((row) => [row.table_name, row.row_id, row.field_name, row.url]),
      [
        ['questions', 'GOD_01', null, 'https://example.org/rules'],
        ['answer_options', 'GOD_01_A01', 'answer_text', 'https://example.org/rules'],
      ],
    );
    assert.match(dry.summary, /Would record 2 citation\(s\)/);
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
    assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
    assert.equal(calls[0].headers['X-Admin-Code'], 'test-code');

    const real = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.equal(real.ok, true);
    assert.deepEqual(real.applied, ['question.text', 'GOD_01_A01.answer_text', 'GOD_01_A01.description', 'GOD_01_A02.answer_text', 'GOD_01_A02.theological_label']);
    const patch = calls.find((c) => c.method === 'PATCH');
    assert.equal(patch.url, 'http://api.test/api/admin/questions/GOD_01');
    assert.equal(patch.body.full_text, 'Which statement best describes your understanding of God?');
    assert.deepEqual(patch.body.options.map((o) => o.answer_text), ['One God, three co-equal persons', 'One God in three modes']);
    assert.equal(patch.body.options[1].description, 'desc A02');
    // Citations travel after the data write, so a citation is never stored
    // without the value it describes.
    const sourcePosts = calls.filter((c) => c.method === 'POST' && c.url.includes('/api/admin/source-refs'));
    assert.equal(sourcePosts.length, 1);
    assert.equal(sourcePosts[0].url, 'http://api.test/api/admin/source-refs/bulk');
    assert.equal(calls.filter((c) => c.method === 'PATCH').at(-1)?.url.endsWith('/questions/GOD_01'), true);
    assert.ok(calls.indexOf(sourcePosts[0]) > calls.indexOf(patch));
    const sourceRows = sourcePosts[0].body.refs;
    assert.equal(sourceRows.length, 2);
    assert.deepEqual(sourceRows[0], {
      table_name: 'questions',
      row_id: 'GOD_01',
      field_name: null,
      citation_text: 'Rule §1',
      url: 'https://example.org/rules',
      retrieved_at: null,
      is_inferred: 0,
      source_strength: 'secondary',
    });
    assert.equal(sourceRows[1].table_name, 'answer_options');
    assert.equal(sourceRows[1].field_name, 'answer_text');
    assert.match(real.summary, /2 citation\(s\) recorded from their sources/);
    // The apply result is slim: keys + timestamp, never the full review and
    // never the request body of a real write.
    assert.equal(real.review, undefined);
    assert.equal(real.request, undefined);
    assert.equal(typeof real.appliedAt, 'string');
    assert.ok(JSON.stringify(real).length < 2048, `real apply result should stay under 2 KB, got ${JSON.stringify(real).length}`);
    const afterApply = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.equal(afterApply.review.items[0].appliedAt, real.appliedAt);
    assert.equal(typeof afterApply.review.items[1].appliedAt, 'string');
    assert.equal(typeof afterApply.review.items[2].appliedAt, 'string'); // keep item receipt, nothing extra written for it
    assert.equal(afterApply.review.items[3].appliedAt, null);
    assert.equal(typeof afterApply.review.items[4].appliedAt, 'string');
    assert.equal(afterApply.review.items[5].appliedAt, null);
    // The untouched listed keep item was auto-approved, so it carries a receipt too.
    assert.equal(typeof afterApply.review.items[6].appliedAt, 'string');
    assert.equal(afterApply.review.items[6].auto, true);
    const persisted = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(typeof persisted.items[0].appliedAt, 'string');
    assert.equal(persisted.items[2].kind, 'keep');

    // Nothing approved and unapplied remains.
    await assert.rejects(
      () => tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:GOD_01' }, exec),
      /No approved, unapplied items/,
    );

    // Re-saving starts a fresh round: decisions and receipts reset.
    const resaved = await tools.get('tc_authoring_checklist_save').execute(
      {
        taskKey: 'question-content:GOD_01',
        items: [
          {
            key: 'x',
            target: 'option:GOD_01_A02:answer_text',
            value: 'New wording',
            rationale: 'r', score: 5,
            sources: [],
          },
        ],
      },
      exec,
    );
    assert.equal(resaved.review, undefined);
    const resavedView = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.equal(resavedView.review.items.length, 1);
    assert.equal(resavedView.review.items[0].kind, 'change');
    assert.equal(resavedView.review.items[0].decision, 'pending');
    assert.equal(resavedView.review.items[0].appliedAt, null);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tool errors are surfaced for bad arguments and unknown reviews', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-authoring-'));
  const tools = fakeContext();
  const exec = makeExec(dir);
  try {
    await assert.rejects(() => tools.get('tc_authoring_begin').execute({ phase: 'bogus', id: 'GOD_01' }, exec), /Unknown phase/);
    await assert.rejects(() => tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'has space' }, exec), /id must be/);
    await assert.rejects(
      () => tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec),
      /No review exists/,
    );
    await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id: 'GOD_01' }, exec);
    await assert.rejects(
      () =>
        tools.get('tc_authoring_checklist_save').execute(
          { taskKey: 'question-hidden:GOD_01', items: [{ key: 'a', target: 'hidden:Theol_Cons_Lib', value: 10 }] },
          exec,
        ),
      /rationale/,
    );
    await assert.rejects(
      () => tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec),
      /No review exists/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('hidden and denomination phases route to their own admin endpoints', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-authoring-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    if (method === 'GET' && url.includes('/questions/')) {
      return jsonResponse({
        ok: true,
        record: {
          ...ALPHA,
          hidden_dimensions: { Theol_Cons_Lib: 85 },
          options: ALPHA.options.map((option, index) => ({
            ...option,
            scoring: Object.fromEntries(AXIS_KEYS.map((axis) => [axis, axis === AXIS_KEYS[0] ? (index === 0 ? 20 : 80) : axis === AXIS_KEYS[1] ? (index === 0 ? 0 : 60) : 'N/A'])),
          })),
        },
      });
    }
    if (method === 'GET' && url.includes('/denominations/')) {
      return jsonResponse({
        ok: true,
        data: {
          denomination: {
            id: 'DENOM_001',
            name: 'Apostolic Church',
            family: 'Restorationist',
            founded_year: 33,
            region_origin: 'Jerusalem',
            description: 'Old description',
            est_members_global: null,
            is_active: false,
          },
          answers: [{ question_id: 'GOD_01', answer_text: 'One God in three persons', certainty: 'Certain', tolerance: 'Discerning', option_ids: ['GOD_01_A01'] }],
          questions: [
            { id: 'GOD_01', options: ALPHA.options.map((o) => ({ id: o.id })), modes: { quick: true, standard: true, deep: true } },
          ],
        },
      });
    }
    return jsonResponse({ ok: true });
  };
  try {
    await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id: 'GOD_01' }, exec);
    const currentHidden = { Theol_Cons_Lib: 85 };
    const currentScoring = (axis) => [
      { option_id: 'GOD_01_A01', answer_text: 'One God in three persons', score: axis === AXIS_KEYS[0] ? 20 : axis === AXIS_KEYS[1] ? 0 : 'N/A' },
      { option_id: 'GOD_01_A02', answer_text: 'One God in three modes', score: axis === AXIS_KEYS[0] ? 80 : axis === AXIS_KEYS[1] ? 60 : 'N/A' },
    ];
    const axisItems = AXIS_KEYS.map((axis) => {
      const before = {
        hidden: currentHidden[axis] ?? 'N/A',
        scoring: currentScoring(axis).map(({ option_id, score }) => ({ option_id, score })),
      };
      const value =
        axis === AXIS_KEYS[0]
          ? { hidden: 30, scoring: [{ ...before.scoring[0], score: 30 }, before.scoring[1]] }
          : axis === AXIS_KEYS[1]
            ? { hidden: 55, scoring: [{ ...before.scoring[0] }, { ...before.scoring[1], score: 60 }] }
            : before;
      return { key: `axis.${axis}`, target: `axis:${axis}`, label: axis, before, value, rationale: 'Rule §2.', score: 5, sources: ['internal'] };
    });
    await tools.get('tc_authoring_checklist_save').execute(
      { taskKey: 'question-hidden:GOD_01', items: axisItems },
      exec,
    );
    await tools.get('tc_authoring_checklist_decide').execute(
      {
        taskKey: 'question-hidden:GOD_01',
        decisions: { [`axis.${AXIS_KEYS[0]}`]: 'implement', [`axis.${AXIS_KEYS[1]}`]: 'implement' },
      },
      exec,
    );
    const hidden = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-hidden:GOD_01' }, exec);
    assert.equal(hidden.ok, true);
    const patches = calls.filter((c) => c.method === 'PATCH');
    assert.equal(patches.length, 2);
    assert.match(patches[0].url, /\/api\/admin\/questions\/GOD_01\/scoring$/);
    assert.equal(patches[0].body.options.GOD_01_A01.Theol_Cons_Lib, 30);
    assert.equal(patches[0].body.options.GOD_01_A02.Theol_Cons_Lib, 80);
    assert.equal(patches[0].body.options.GOD_01_A01.Social_Cons_Lib, 0);
    assert.equal(Object.keys(patches[0].body.options.GOD_01_A01).length, AXIS_KEYS.length);
    assert.match(patches[1].url, /\/api\/admin\/questions\/GOD_01\/hidden$/);
    assert.equal(patches[1].body.axes.Theol_Cons_Lib, 30);
    assert.equal(patches[1].body.axes.Social_Cons_Lib, 55);
    // All 12 axes are applied: the two explicitly approved ones, plus the ten
    // deterministic-clean unchanged axes that were auto-approved on submit.
    assert.equal(hidden.review, undefined);
    assert.deepEqual([...hidden.applied].sort(), [...AXIS_KEYS.map((axis) => `axis.${axis}`)].sort());
    const hiddenView = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-hidden:GOD_01' }, exec);
    const marked = hiddenView.review.items.filter((item) => item.appliedAt).map((item) => item.key).sort();
    assert.deepEqual(marked, [...AXIS_KEYS.map((axis) => `axis.${axis}`)].sort());
    assert.equal(hiddenView.review.items.filter((item) => item.auto).length, 10);
    assert.equal(hiddenView.review.items.length, 12);

    const begun = await tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' }, exec);
    assert.equal(begun.taskKey, 'denomination-data:quick:DENOM_001');
    assert.equal(begun.review.scope, 'quick');
    // Complete checklist for the explicit quick scope: the 4 answer fields of
    // the single quick question (the profile is a separate review).
    const answerCitation = { title: 'Denominational statement', url: 'https://example.org/statement', strength: 'primary' };
    const answerItems = [
      { key: 'answer.answer_text', target: 'answer:GOD_01:answer_text', before: 'One God in three persons', value: 'One God in three persons', rationale: 'Rule §3.', score: 5, sources: [answerCitation] },
      // Certainty and tolerance are judgments about the answer: no sources here.
      { key: 'cert', target: 'answer:GOD_01:certainty', before: 'Certain', value: 'Leaning', rationale: 'Rule §3.', score: 5, sources: [] },
      { key: 'answer.tolerance', target: 'answer:GOD_01:tolerance', before: 'Discerning', value: 'Discerning', rationale: 'Rule §3.', score: 5, sources: [] },
      { key: 'answer.option_ids', target: 'answer:GOD_01:option_ids', before: ['GOD_01_A01'], value: ['GOD_01_A01'], rationale: 'Rule §3.', score: 5, sources: [] },
    ];
    await tools.get('tc_authoring_checklist_save').execute(
      { taskKey: 'denomination-data:quick:DENOM_001', items: answerItems },
      exec,
    );
    await tools.get('tc_authoring_checklist_decide').execute(
      { taskKey: 'denomination-data:quick:DENOM_001', decisions: { cert: 'implement' } },
      exec,
    );
    const denom = await tools.get('tc_authoring_apply').execute({ taskKey: 'denomination-data:quick:DENOM_001' }, exec);
    assert.equal(denom.ok, true);
    const denomPatch = calls.filter((c) => c.method === 'PATCH').find((c) => c.url.includes('/denominations/'));
    assert.equal(denomPatch.url, 'http://api.test/api/admin/denominations/DENOM_001');
    assert.equal(denomPatch.body.answers[0].certainty, 'Leaning');
    assert.equal(denomPatch.body.description, undefined);
    // Only the answer citation is stored: no certainty/tolerance rows.
    const denomSources = calls
      .filter((c) => c.method === 'POST' && /source-refs/.test(c.url))
      .flatMap((c) => c.body?.refs ?? [])
      .filter((row) => row.table_name === 'denomination_answers')
      .map((row) => row.field_name);
    assert.ok(denomSources.length > 0);
    assert.deepEqual([...new Set(denomSources)], ['answer']);

    // A new denomination review requires an explicit slice; "all" is legacy
    // read-only and is refused for new reviews, while "metadata" is its own review.
    const quick = await tools.get('tc_authoring_begin').execute(
      { phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' },
      exec,
    );
    assert.equal(quick.created, false);
    assert.equal(quick.taskKey, 'denomination-data:quick:DENOM_001');
    assert.equal(JSON.parse(await readFile(join(dir, '.theocompass', 'authoring', 'denomination-data_quick_DENOM_001.json'), 'utf8')).scope, 'quick');
    await assert.rejects(
      () => tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001' }, exec),
      /needs an explicit scope/,
    );
    await assert.rejects(
      () => tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'all' }, exec),
      /not allowed for a new review/,
    );
    const meta = await tools.get('tc_authoring_begin').execute(
      { phase: 'denomination-data', id: 'DENOM_001', scope: 'metadata' },
      exec,
    );
    assert.equal(meta.created, true);
    assert.equal(meta.taskKey, 'denomination-data:metadata:DENOM_001');
    // Aliases normalise onto the same review task key.
    const alias = await tools.get('tc_authoring_begin').execute(
      { phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' },
      exec,
    );
    assert.equal(alias.taskKey, quick.taskKey);
    await assert.rejects(
      () => tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'GOD_01', scope: 'quick' }, exec),
      /scope only applies to denomination-data/,
    );
    await assert.rejects(
      () => tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'weekly' }, exec),
      /unknown denomination scope/,
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('apply refuses to write when the checklist omits a piece of data', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-authoring-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    return jsonResponse({ ok: true, record: { ...ALPHA } });
  };
  try {
    await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    // Only one option field is listed: the wording and the other fields are missing.
    await tools.get('tc_authoring_checklist_save').execute(
      {
        taskKey: 'question-content:GOD_01',
        items: [
          {
            key: 'a',
            target: 'option:GOD_01_A01:answer_text',
            before: 'One God in three persons',
            value: 'One God, three co-equal persons',
            rationale: 'Sharper.', score: 5,
          },
        ],
      },
      exec,
    );
    await tools.get('tc_authoring_checklist_decide').execute(
      { taskKey: 'question-content:GOD_01', decisions: { a: 'implement' } },
      exec,
    );
    const refused = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.equal(refused.ok, false);
    assert.equal(refused.applied.length, 0);
    assert.match(refused.summary, /omits 6 target\(s\)/);
    assert.ok(refused.errors.some((e) => /omits question:text/.test(e.message)));
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('comments, review note and decisions survive a checklist re-save', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-authoring-'));
  const tools = fakeContext();
  const exec = makeExec(dir);
  try {
    const begun = await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    const key = begun.taskKey;
    const items = [
      { key: 'wording', target: 'question:text', label: 'Wording', before: ALPHA.full_text, value: 'Which statement best describes God?', rationale: 'Plain wording.', score: 5 },
      { key: 'a01', target: 'option:GOD_01_A01:answer_text', label: 'A01 answer', before: 'One God in three persons', value: 'One God in three persons', rationale: 'Fits.', score: 5 },
    ];
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: key, items }, exec);
    const decided = await tools.get('tc_authoring_checklist_decide').execute(
      {
        taskKey: key,
        decisions: {
          wording: { decision: 'implement', comment: 'Prefer this shorter form.' },
          a01: { comment: 'Double-check against the source.' },
        },
        note: 'Overall: good to go once the note is checked.',
      },
      exec,
    );
    assert.equal(decided.review.note, 'Overall: good to go once the note is checked.');
    assert.equal(decided.review.items[0].decision, 'implement');
    assert.equal(decided.review.items[0].comment, 'Prefer this shorter form.');
    assert.equal(decided.review.items[1].decision, 'pending');
    assert.equal(decided.review.items[1].comment, 'Double-check against the source.');

    // Same proposals re-saved: the reviewer's decisions and comments stay.
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: key, items }, exec);
    const kept = await tools.get('tc_authoring_checklist_get').execute({ taskKey: key }, exec);
    assert.equal(kept.review.note, 'Overall: good to go once the note is checked.');
    assert.equal(kept.review.items[0].decision, 'implement');
    assert.equal(kept.review.items[0].comment, 'Prefer this shorter form.');
    assert.equal(kept.review.items[1].decision, 'pending');

    // A changed proposal resets its decision but never loses the comment.
    const changed = items.map((item, i) => (i === 0 ? { ...item, value: 'Which statement best describes your understanding of God?' } : item));
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: key, items: changed }, exec);
    const reverted = await tools.get('tc_authoring_checklist_get').execute({ taskKey: key }, exec);
    assert.equal(reverted.review.items[0].decision, 'pending');
    assert.equal(reverted.review.items[0].comment, 'Prefer this shorter form.');
    assert.equal(reverted.review.items[1].comment, 'Double-check against the source.');

    // A changed citation set on an otherwise unchanged value is a changed
    // proposal: it must reset the approval receipt so the new sources are applied.
    const recited = changed.map((item, i) => (i === 0
      ? { ...item, sources: [{ title: 'A primary source', url: 'https://example.org/source', strength: 'primary' }] }
      : item));
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: key, items: recited }, exec);
    const recitation = await tools.get('tc_authoring_checklist_get').execute({ taskKey: key }, exec);
    assert.equal(recitation.review.items[0].decision, 'pending');
    assert.equal(recitation.review.items[0].appliedAt, null);
    assert.equal(recitation.review.items[0].sources[0].url, 'https://example.org/source');

    await assert.rejects(
      () => tools.get('tc_authoring_checklist_decide').execute({ taskKey: key, decisions: { nope: 'implement' } }, exec),
      /unknown item key/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
