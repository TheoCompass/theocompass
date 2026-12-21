import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';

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
function recordFor(id) {
  return {
    id,
    full_text: 'What is your view of God?',
    options: [
      { id: `${id}_A01`, answer_text: 'God is one being', theological_label: 'Unitarian', description: 'God exists as a single being.' },
      { id: `${id}_A02`, answer_text: 'God is three persons', theological_label: 'Trinitarian', description: 'God exists as three distinct persons.' },
    ],
  };
}

/** One complete, valid question-content checklist; `changeOption` is the option id whose answer text is reworded. */
function contentItems(record, changeOption = null) {
  const items = [
    {
      key: 'question.text',
      target: 'question:text',
      label: 'Question wording',
      before: record.full_text,
      value: record.full_text,
      rationale: 'Plain wording that fits the limits; kept.',
      score: 5,
    },
  ];
  for (const option of record.options) {
    const answer = option.id === changeOption ? option.answer_text.replace('God is', 'God is only') : option.answer_text;
    items.push(
      { key: `${option.id}.answer_text`, target: `option:${option.id}:answer_text`, label: `${option.id} — answer text`, before: option.answer_text, value: answer, rationale: 'Plain wording that fits the limits.', score: 4 },
      { key: `${option.id}.description`, target: `option:${option.id}:description`, label: `${option.id} — description`, before: option.description, value: option.description, rationale: 'Plain sentence that fits the limits; kept.', score: 4 },
      { key: `${option.id}.theological_label`, target: `option:${option.id}:theological_label`, label: `${option.id} — label`, before: option.theological_label, value: option.theological_label, rationale: 'Label names the tradition; kept.', score: 4 },
    );
  }
  return items;
}

/** Create review, save items and approve everything implement. */
async function prepare(tools, exec, id, options = {}) {
  const record = recordFor(id);
  const begun = await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id }, exec);
  const items = options.items ?? contentItems(record, options.changeOption ?? null);
  await tools.get('tc_authoring_checklist_save').execute({ taskKey: begun.taskKey, items }, exec);
  const decisions = Object.fromEntries(items.map((item) => [item.key, 'implement']));
  await tools.get('tc_authoring_checklist_decide').execute({ taskKey: begun.taskKey, decisions }, exec);
  return { taskKey: begun.taskKey, record };
}

/** Fake admin API: serves GET records and records every PATCH. */
function stubAdmin(records) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: u.pathname, body });
    const match = u.pathname.match(/^\/api\/admin\/questions\/([^/]+)$/);
    if (method === 'GET' && match) return jsonResponse({ ok: true, record: records[match[1]] });
    if (method === 'PATCH') return jsonResponse({ ok: true });
    return new Response(JSON.stringify({ ok: false, error: 'unexpected request' }), { status: 404, headers: { 'content-type': 'application/json' } });
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

test('tc_authoring_apply_batch: applies every approved review serially and reports a slim result per entity', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-apply-batch-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const records = { GOD_01: recordFor('GOD_01'), GOD_02: recordFor('GOD_02') };
  const api = stubAdmin(records);
  try {
    await prepare(tools, exec, 'GOD_01', { changeOption: 'GOD_01_A01' });
    await prepare(tools, exec, 'GOD_02', { changeOption: 'GOD_02_A02' });

    const result = await tools.get('tc_authoring_apply_batch').execute(
      { taskKeys: ['question-content:GOD_01', 'question-content:GOD_02'], refreshExports: false },
      exec,
    );
    assert.equal(result.ok, true, result.summary);
    assert.equal(result.dryRun, false);
    assert.equal(result.exports, null);
    assert.deepEqual(result.results.map((r) => r.taskKey), ['question-content:GOD_01', 'question-content:GOD_02']);
    for (const entry of result.results) {
      assert.equal(entry.ok, true, entry.summary);
      assert.equal(entry.dryRun, false);
      assert.equal(typeof entry.appliedAt, 'string');
      assert.equal(entry.applied.length, 7);
      assert.equal(entry.review, undefined);
      assert.equal(entry.request, undefined);
      assert.ok(JSON.stringify(entry).length < 2048);
    }
    // Serial, in order: GET then PATCH for GOD_01 before GET then PATCH for GOD_02.
    assert.deepEqual(api.calls.map((c) => `${c.method} ${c.path}`), [
      'GET /api/admin/questions/GOD_01',
      'PATCH /api/admin/questions/GOD_01',
      'GET /api/admin/questions/GOD_02',
      'PATCH /api/admin/questions/GOD_02',
    ]);
    // The first answer was reworded; the other option text rode along unchanged in the full option list.
    assert.deepEqual(api.calls[1].body.options, [
      { id: 'GOD_01_A01', answer_text: 'God is only one being', description: 'God exists as a single being.', theological_label: 'Unitarian' },
      { id: 'GOD_01_A02', answer_text: 'God is three persons', description: 'God exists as three distinct persons.', theological_label: 'Trinitarian' },
    ]);
    assert.match(result.summary, /Applied batch: 2\/2 ok\./);

    for (const key of ['question-content:GOD_01', 'question-content:GOD_02']) {
      const after = await tools.get('tc_authoring_checklist_get').execute({ taskKey: key }, exec);
      assert.equal(after.review.items.filter((i) => typeof i.appliedAt === 'string').length, 7);
    }

    // A second call finds nothing left to apply and writes nothing.
    const before = api.calls.length;
    const again = await tools.get('tc_authoring_apply_batch').execute(
      { taskKeys: ['question-content:GOD_01', 'question-content:GOD_02'], refreshExports: false },
      exec,
    );
    assert.equal(again.ok, false);
    assert.equal(again.exports, null);
    assert.ok(again.results.every((r) => r.ok === false && /No approved, unapplied items/.test(r.errors[0].message)));
    assert.equal(api.calls.length, before);
  } finally {
    api.restore();
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_apply_batch: a refused or failing entity is reported and the rest still apply', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-apply-batch-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const records = { GOD_01: recordFor('GOD_01'), GOD_03: recordFor('GOD_03') };
  const api = stubAdmin(records);
  try {
    // GOD_02: an incomplete checklist (only the wording) — rejected by the completeness guard, never written.
    records.GOD_02 = recordFor('GOD_02');
    const partial = contentItems(records.GOD_02).slice(0, 2);
    await prepare(tools, exec, 'GOD_02', { items: partial });
    await prepare(tools, exec, 'GOD_01', { changeOption: 'GOD_01_A01' });

    const result = await tools.get('tc_authoring_apply_batch').execute(
      { taskKeys: ['question-content:NOPE_99', 'question-content:GOD_02', 'question-content:GOD_01'], refreshExports: false },
      exec,
    );
    assert.equal(result.ok, false);
    assert.equal(result.results.length, 3);
    assert.equal(result.results[0].ok, false);
    assert.match(result.results[0].errors[0].message, /No review exists for "question-content:NOPE_99"/);
    assert.equal(result.results[1].ok, false);
    assert.match(result.results[1].summary, /Nothing written — the checklist omits/);
    assert.ok(result.results[1].errors.some((e) => /checklist omits option:GOD_02_A02:answer_text/.test(e.message)));
    assert.equal(result.results[2].ok, true);
    assert.deepEqual(api.calls.filter((c) => c.method === 'PATCH').map((c) => c.path), ['/api/admin/questions/GOD_01']);
    assert.match(result.summary, /Applied batch: 1\/3 ok\./);
    assert.match(result.summary, /question-content:GOD_02: NOT applied — checklist omits/);
  } finally {
    api.restore();
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_apply_batch: dryRun plans each entity, sends nothing and skips exports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-apply-batch-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const records = { GOD_01: recordFor('GOD_01'), GOD_02: recordFor('GOD_02') };
  const api = stubAdmin(records);
  try {
    await prepare(tools, exec, 'GOD_01', { changeOption: 'GOD_01_A01' });
    await prepare(tools, exec, 'GOD_02', { changeOption: 'GOD_02_A02' });

    const result = await tools.get('tc_authoring_apply_batch').execute(
      { taskKeys: ['question-content:GOD_01', 'question-content:GOD_02'], dryRun: true },
      exec,
    );
    assert.equal(result.ok, true, result.summary);
    assert.equal(result.dryRun, true);
    assert.equal(result.exports, null);
    assert.deepEqual(api.calls.map((c) => `${c.method} ${c.path}`), ['GET /api/admin/questions/GOD_01', 'GET /api/admin/questions/GOD_02']);
    for (const entry of result.results) {
      assert.equal(entry.ok, true);
      assert.equal(entry.dryRun, true);
      assert.equal(entry.appliedAt, null);
      assert.equal(entry.request.method, 'PATCH');
      assert.equal(entry.applied.length, 7);
    }
    assert.match(result.summary, /\(dry run — nothing written or exported\)/);

    // Nothing was marked applied: a real run still has work to do.
    const get = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-content:GOD_01' }, exec);
    assert.ok(get.review.items.every((item) => item.appliedAt == null));
  } finally {
    api.restore();
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_apply_batch: by batchId, exports run once after successful writes; a batch without scripts says exports were not refreshed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-apply-batch-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const records = { GOD_01: recordFor('GOD_01'), GOD_02: recordFor('GOD_02') };
  const api = stubAdmin(records);
  try {
    const batch = await tools.get('tc_authoring_batch_begin').execute({ phase: 'question-content', entities: ['GOD_01', 'GOD_02'] }, exec);
    await prepare(tools, exec, 'GOD_01', { changeOption: 'GOD_01_A01' });
    await prepare(tools, exec, 'GOD_02', { changeOption: 'GOD_02_A02' });

    // No pipeline scripts in this temp workspace: the writes succeed, exports are skipped and reported.
    const noScripts = await tools.get('tc_authoring_apply_batch').execute({ batchId: batch.batchId }, exec);
    assert.equal(noScripts.ok, false);
    assert.deepEqual(noScripts.results.map((r) => r.taskKey), ['question-content:GOD_01', 'question-content:GOD_02']);
    assert.ok(noScripts.results.every((r) => r.ok === true));
    assert.equal(noScripts.exports.skipped, true);
    assert.equal(noScripts.exports.ok, false);
    assert.match(noScripts.summary, /Applied batch: 2\/2 ok\./);
    assert.match(noScripts.summary, /Exports not refreshed: pipeline scripts not found/);
    assert.deepEqual(api.calls.filter((c) => c.method === 'PATCH').length, 2);
  } finally {
    api.restore();
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_apply_batch: with the pipeline scripts present the exports run once after all writes, local for loopback API', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-apply-batch-'));
  await mkdir(join(dir, 'scripts'), { recursive: true });
  const p = (name) => join(dir, 'scripts', name);
  await writeFile(p('export_masters.py'), "import sys, pathlib\npathlib.Path('calls.txt').open('a').write('masters ' + ' '.join(sys.argv[1:]) + '\\n')\n", 'utf8');
  await writeFile(p('build_precomputed.js'), "require('fs').appendFileSync('calls.txt', 'precomputed\\n');\n", 'utf8');
  await writeFile(p('generate_sql_seed.py'), "open('calls.txt', 'a').write('seed\\n')\n", 'utf8');
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  const previousBase = process.env.THEOCOMPASS_API_BASE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const records = { GOD_01: recordFor('GOD_01'), GOD_02: recordFor('GOD_02') };
  const api = stubAdmin(records);
  const tools = fakeContext({ baseUrl: 'http://127.0.0.1:8787' });
  const exec = makeExec(dir);
  try {
    await prepare(tools, exec, 'GOD_01', { changeOption: 'GOD_01_A01' });
    await prepare(tools, exec, 'GOD_02', { changeOption: 'GOD_02_A02' });

    const result = await tools.get('tc_authoring_apply_batch').execute(
      { taskKeys: ['question-content:GOD_01', 'question-content:GOD_02'] },
      exec,
    );
    assert.equal(result.ok, true, result.summary);
    assert.equal(result.exports.ok, true, result.exports.summary);
    assert.equal(result.exports.local, true);
    assert.deepEqual(result.exports.steps.map((s) => s.name), ['masters:export', 'build:precomputed', 'generate:seed']);
    // Writes first, then the export chain exactly once.
    const patchCalls = api.calls.filter((c) => c.method === 'PATCH').length;
    assert.equal(patchCalls, 2);
    const calls = (await readFile(join(dir, 'calls.txt'), 'utf8')).trim().split('\n');
    assert.deepEqual(calls, ['masters --local', 'precomputed', 'seed']);
    assert.match(result.summary, /Exports regenerated \(local D1\)/);
  } finally {
    api.restore();
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    if (previousBase === undefined) delete process.env.THEOCOMPASS_API_BASE;
    else process.env.THEOCOMPASS_API_BASE = previousBase;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_apply_batch: requires exactly one of taskKeys or batchId', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-apply-batch-'));
  const tools = fakeContext();
  const exec = makeExec(dir);
  try {
    const tool = tools.get('tc_authoring_apply_batch');
    await assert.rejects(() => tool.execute({}, exec), /Give exactly one of taskKeys/);
    await assert.rejects(() => tool.execute({ taskKeys: ['question-content:GOD_01'], batchId: 'b1' }, exec), /Give exactly one of taskKeys/);
    // An empty taskKeys array with a batchId is treated as "by batch": the missing batch is reported.
    await assert.rejects(() => tool.execute({ taskKeys: [], batchId: 'b1' }, exec), /No batch exists with id/);
    await assert.rejects(() => tool.execute({ taskKeys: [] }, exec), /Give exactly one of taskKeys/);
    await assert.rejects(() => tool.execute({ taskKeys: [42] }, exec), /taskKeys must be non-empty task key strings/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
