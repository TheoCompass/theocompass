import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';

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

test('plugin registers the five authoring tools', () => {
  const tools = fakeContext();
  assert.deepEqual([...tools.keys()], [
    'tc_authoring_begin',
    'tc_authoring_checklist_save',
    'tc_authoring_checklist_get',
    'tc_authoring_checklist_decide',
    'tc_authoring_apply',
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
    calls.push({ url, method, body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers });
    if (method === 'GET') return jsonResponse({ ok: true, record: { ...ALPHA } });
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

    const saved = await tools.get('tc_authoring_checklist_save').execute(
      {
        taskKey: 'question-content:GOD_01',
        items: [
          {
            key: 'GOD_01_A01.answer_text',
            target: 'option:GOD_01_A01:answer_text',
            label: 'Option A01 — answer text',
            before: 'One God in three persons',
            value: 'One God, three co-equal persons',
            rationale: 'Sharper wording, same doctrine.',
            sources: [{ title: 'Rule §4', url: 'https://example.org/rules' }],
          },
          {
            key: 'GOD_01_A02.description',
            target: 'option:GOD_01_A02:description',
            label: 'Option A02 — description',
            before: 'desc A02',
            value: 'Not approved description',
            rationale: 'Tone.',
            sources: ['House style'],
          },
          {
            key: 'GOD_01_A01.theological_label',
            target: 'option:GOD_01_A01:theological_label',
            label: 'Option A01 — label',
            before: 'Trinitarian',
            value: 'Trinitarian (Nicene)',
            rationale: 'More specific.',
            sources: [],
          },
        ],
      },
      exec,
    );
    assert.equal(saved.review.items.length, 3);
    assert.deepEqual(saved.review.items.map((i) => i.decision), ['pending', 'pending', 'pending']);
    assert.equal(saved.review.items[0].sources[0].url, 'https://example.org/rules');

    const decided = await tools.get('tc_authoring_checklist_decide').execute(
      {
        taskKey: 'question-content:GOD_01',
        decisions: { 'GOD_01_A01.answer_text': 'implement', 'GOD_01_A02.description': 'not_implement' },
      },
      exec,
    );
    assert.deepEqual(decided.review.items.map((i) => i.decision), ['implement', 'not_implement', 'pending']);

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
    assert.deepEqual(dry.applied, ['GOD_01_A01.answer_text']);
    assert.equal(dry.request.path, '/api/admin/questions/GOD_01');
    assert.equal(dry.request.body.options[0].answer_text, 'One God, three co-equal persons');
    assert.equal(dry.request.body.options[1].description, 'desc A02');
    assert.equal(dry.request.body.options[0].theological_label, 'Trinitarian');
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
    assert.equal(calls[0].headers['X-Admin-Code'], 'test-code');

    const real = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.equal(real.ok, true);
    assert.deepEqual(real.applied, ['GOD_01_A01.answer_text']);
    const patch = calls.find((c) => c.method === 'PATCH');
    assert.equal(patch.url, 'http://api.test/api/admin/questions/GOD_01');
    assert.deepEqual(patch.body.options.map((o) => o.answer_text), ['One God, three co-equal persons', 'One God in three modes']);
    assert.equal(patch.body.options[1].description, 'desc A02');
    assert.equal(typeof real.review.items[0].appliedAt, 'string');
    assert.equal(real.review.items[1].appliedAt, null);
    assert.equal(real.review.items[2].appliedAt, null);
    const persisted = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(typeof persisted.items[0].appliedAt, 'string');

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
            rationale: 'r',
            sources: [],
          },
        ],
      },
      exec,
    );
    assert.equal(resaved.review.items.length, 1);
    assert.equal(resaved.review.items[0].decision, 'pending');
    assert.equal(resaved.review.items[0].appliedAt, null);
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
    if (method === 'GET' && url.includes('/questions/')) return jsonResponse({ ok: true, record: { ...ALPHA, hidden_dimensions: { Theol_Cons_Lib: 85 } } });
    if (method === 'GET' && url.includes('/denominations/')) {
      return jsonResponse({
        ok: true,
        data: {
          denomination: { id: 'DENOM_001' },
          answers: [{ question_id: 'GOD_01', answer_text: 'One God in three persons', certainty: 'Certain', tolerance: 'Discerning', option_ids: ['GOD_01_A01'] }],
          questions: ALPHA.options ? [{ id: 'GOD_01', options: ALPHA.options.map((o) => ({ id: o.id })) }] : [],
        },
      });
    }
    return jsonResponse({ ok: true });
  };
  try {
    await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id: 'GOD_01' }, exec);
    await tools.get('tc_authoring_checklist_save').execute(
      {
        taskKey: 'question-hidden:GOD_01',
        items: [{ key: 'Theol_Cons_Lib', target: 'hidden:Theol_Cons_Lib', value: 30, rationale: 'Rule §5.', sources: ['internal'] }],
      },
      exec,
    );
    await tools.get('tc_authoring_checklist_decide').execute(
      { taskKey: 'question-hidden:GOD_01', decisions: { Theol_Cons_Lib: 'implement' } },
      exec,
    );
    const hidden = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-hidden:GOD_01' }, exec);
    assert.equal(hidden.ok, true);
    const patch = calls.find((c) => c.method === 'PATCH');
    assert.match(patch.url, /\/api\/admin\/questions\/GOD_01\/hidden$/);
    assert.equal(patch.body.axes.Theol_Cons_Lib, 30);
    assert.equal(patch.body.axes.Social_Cons_Lib, 'N/A');

    await tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001' }, exec);
    await tools.get('tc_authoring_checklist_save').execute(
      {
        taskKey: 'denomination-data:DENOM_001',
        items: [
          { key: 'cert', target: 'answer:GOD_01:certainty', value: 'Leaning', rationale: 'Rule §6.', sources: ['internal'] },
          { key: 'desc', target: 'denomination:description', value: 'New description', rationale: 'Rule §6.', sources: [] },
        ],
      },
      exec,
    );
    await tools.get('tc_authoring_checklist_decide').execute(
      { taskKey: 'denomination-data:DENOM_001', decisions: { cert: 'implement', desc: 'not_implement' } },
      exec,
    );
    const denom = await tools.get('tc_authoring_apply').execute({ taskKey: 'denomination-data:DENOM_001' }, exec);
    assert.equal(denom.ok, true);
    const denomPatch = calls.filter((c) => c.method === 'PATCH').find((c) => c.url.includes('/denominations/'));
    assert.equal(denomPatch.url, 'http://api.test/api/admin/denominations/DENOM_001');
    assert.equal(denomPatch.body.answers[0].certainty, 'Leaning');
    assert.equal(denomPatch.body.description, undefined);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});
