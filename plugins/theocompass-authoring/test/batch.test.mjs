import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';
import { MAX_AWAITING_REVIEW, normalizeBatchEntities, batchEntryStatus } from '../lib/batch.js';
import { buildBatchOverviewSpec, buildBatchPages, countNodes, san } from '../lib/render.js';
import { readReview } from '../lib/store.js';

function fakeTools() {
  const tools = new Map();
  plugin.apply({ tools: { register: (tool) => tools.set(tool.name, tool) } }, { baseUrl: 'http://api.test' });
  return tools;
}
const exec = (cwd) => ({ agent: { session: { header: { cwd } } } });

/** Minimal complete question-hidden checklist: two carded axes, one skimmable. */
function hiddenItems(choice = 40) {
  const pair = (a, b) => [{ option_id: 'GOD_01_A01', score: a }, { option_id: 'GOD_01_A02', score: b }];
  return [
    { key: 'axis.Theol_Cons_Lib', target: 'axis:Theol_Cons_Lib', label: 'Theology', score: 8, before: { hidden: 80, scoring: pair(20, 80) }, value: { hidden: 80, scoring: pair(20, choice) }, rationale: 'distinct levels and spread justify the base' },
    { key: 'axis.Counter_Pro_Modern', target: 'axis:Counter_Pro_Modern', label: 'Counter', score: 7, before: { hidden: 56, scoring: pair(10, 70) }, value: { hidden: 56, scoring: pair(10, 70) }, rationale: 'distinct levels hold the same values' },
    { key: 'axis.Super_Nat', target: 'axis:Super_Nat', label: 'Supernatural', score: 2, before: { hidden: 'N/A', scoring: pair('N/A', 'N/A') }, value: { hidden: 'N/A', scoring: pair('N/A', 'N/A') }, rationale: 'all tied, so the axis is dropped as N/A' },
  ];
}

test('normalizeBatchEntities enforces phase, caps, uniqueness and disjoint denomination slices', () => {
  assert.equal(normalizeBatchEntities('question-hidden', ['GOD_01', 'GOD_02']).ok, true);
  assert.equal(normalizeBatchEntities('question-hidden', ['GOD_01', 'GOD_01']).ok, false);
  const thirteen = Array.from({ length: 13 }, (_, i) => `GOD_${String(i + 1).padStart(2, '0')}`);
  assert.equal(normalizeBatchEntities('question-hidden', thirteen.slice(0, 12)).ok, true);
  assert.equal(normalizeBatchEntities('question-hidden', thirteen).ok, false);
  assert.equal(normalizeBatchEntities('question-hidden', [{ id: 'GOD_01', scope: 'quick' }]).ok, false);
  assert.equal(normalizeBatchEntities('nonsense', ['GOD_01']).ok, false);
  const disjoint = normalizeBatchEntities('denomination-data', [{ id: 'DENOM_001', scope: 'quick' }, { id: 'DENOM_001', scope: 'deep-extra' }]);
  assert.equal(disjoint.ok, true);
  const overlap = normalizeBatchEntities('denomination-data', [{ id: 'DENOM_001', scope: 'all' }, { id: 'DENOM_001', scope: 'quick' }]);
  assert.equal(overlap.ok, false);
  assert.match(overlap.errors[0], /overlap/);
  assert.equal(normalizeBatchEntities('denomination-data', [{ id: 'DENOM_001', scope: 'all' }, { id: 'DENOM_002', scope: 'quick' }]).ok, true);
});

test('batchEntryStatus derives statuses from review progress and explicit failure', () => {
  const item = (decision, appliedAt = null) => ({ kind: 'change', score: 5, decision, appliedAt });
  assert.equal(batchEntryStatus({ state: 'queued' }, { items: [] }).status, 'queued');
  assert.equal(batchEntryStatus({ state: 'running' }, { items: [] }).status, 'running');
  assert.equal(batchEntryStatus({ state: 'failed' }, { items: [] }).status, 'failed');
  assert.equal(batchEntryStatus({ state: 'running' }, { items: [item('pending')] }).status, 'needs_review');
  assert.equal(batchEntryStatus({}, { items: [item('implement'), item('pending')] }).status, 'partially_decided');
  assert.equal(batchEntryStatus({}, { items: [item('implement')] }).status, 'ready_to_apply');
  const applied = { items: [item('implement', '2026-01-01T00:00:00.000Z')] };
  assert.equal(batchEntryStatus({}, applied).status, 'applied');
  assert.equal(batchEntryStatus({}, { items: [item('not_implement')] }).status, 'decided');
});

test('batch_begin -> workers save -> merged page -> batch_decide -> statuses', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-batch-'));
  try {
    const tools = fakeTools();
    const ex = exec(dir);
    const begun = await tools.get('tc_authoring_batch_begin').execute({ phase: 'question-hidden', entities: ['GOD_01', 'GOD_02'] }, ex);
    assert.equal(begun.ok, true);
    assert.equal(begun.entries.length, 2);
    assert.deepEqual(begun.entries.map((e) => e.status), ['queued', 'queued']);
    const batchId = begun.batchId;
    const key0 = 'question-hidden:GOD_01';
    const key1 = 'question-hidden:GOD_02';

    const running = await tools.get('tc_authoring_batch_mark').execute({ batchId, taskKey: key0, state: 'running' }, ex);
    assert.equal(running.entries[0].status, 'running');

    // Both workers save checklists with the same item keys/targets (the normal case).
    for (const [key, choice] of [[key0, 40], [key1, 60]]) {
      await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id: key.split(':')[1] }, ex);
      await tools.get('tc_authoring_checklist_save').execute({ taskKey: key, items: hiddenItems(choice) }, ex);
    }
    const afterSave = await tools.get('tc_authoring_batch_get').execute({ batchId }, ex);
    assert.deepEqual(afterSave.entries.map((e) => e.status), ['needs_review', 'needs_review']);
    // Same review-attention shape: both fully fit on one merged page.
    assert.equal(afterSave.pages.length, 1);
    assert.deepEqual(afterSave.pages[0].taskKeys, [key0, key1]);

    const reviews = {
      [key0]: await readReview(dir, key0),
      [key1]: await readReview(dir, key1),
    };
    const built = buildBatchPages({ id: batchId, phase: 'question-hidden', entities: begun.batch.entities }, reviews);
    assert.equal(built.pages.length, 1);
    const spec = built.pages[0].spec;
    assert.ok(countNodes(spec) <= 196);
    const flat = JSON.stringify(spec);
    // Field ids are namespaced by batch index, so identical item keys do not collide.
    assert.ok(flat.includes('"e0_d_axis_Theol_Cons_Lib"'));
    assert.ok(flat.includes('"e1_d_axis_Theol_Cons_Lib"'));
    assert.ok(flat.includes('"e0_review_note"') && flat.includes('"e1_review_note"'));
    assert.equal(flat.includes('"d_axis_Theol_Cons_Lib"'), false);
    const submits = spec.items.filter((node) => node.type === 'submit');
    assert.equal(submits.length, 1);
    assert.equal(submits[0].action, `save_batch_${san(batchId)}`);
    assert.equal(spec.title, `Batch ${batchId} · question-hidden — page 1/1`);

    // Overview lists both entities and their derived statuses.
    const overview = buildBatchOverviewSpec(begun.batch, afterSave.entries);
    const table = overview.items.find((node) => node.type === 'table');
    assert.deepEqual(table.rows.map((row) => [row[0], row[1]]), [[key0, 'needs_review'], [key1, 'needs_review']]);

    // The reviewer implements the first axis on entity 0 and rejects the second on entity 1.
    const decided = await tools.get('tc_authoring_batch_decide').execute({
      batchId,
      fields: {
        e0_d_axis_Theol_Cons_Lib: 'Implement',
        e0_c_axis_Theol_Cons_Lib: 'scores look right',
        e1_d_axis_Counter_Pro_Modern: 'Not implement',
        e1_review_note: 'needs another look',
        e0_d_axis_Counter_Pro_Modern: '',
      },
    }, ex);
    assert.equal(decided.recorded.length, 2);
    const r0 = await readReview(dir, key0);
    const r1 = await readReview(dir, key1);
    assert.equal(r0.items.find((i) => i.key === 'axis.Theol_Cons_Lib').decision, 'implement');
    assert.equal(r0.items.find((i) => i.key === 'axis.Theol_Cons_Lib').comment, 'scores look right');
    assert.equal(r0.items.find((i) => i.key === 'axis.Counter_Pro_Modern').decision, 'pending');
    assert.equal(r0.note, '');
    assert.equal(r1.items.find((i) => i.key === 'axis.Counter_Pro_Modern').decision, 'not_implement');
    assert.equal(r1.items.find((i) => i.key === 'axis.Theol_Cons_Lib').decision, 'pending');
    assert.equal(r1.note, 'needs another look');

    const final = await tools.get('tc_authoring_batch_get').execute({ batchId }, ex);
    assert.deepEqual(final.entries.map((e) => e.status), ['partially_decided', 'partially_decided']);
    // Entity 0's clean low-attention item (Super_Nat) was auto-approved as Implement;
    // entity 1 carries an overall note, which pauses auto-approval for its listed items.
    assert.equal(r0.items.find((i) => i.key === 'axis.Super_Nat').decision, 'implement');
    assert.equal(r0.items.find((i) => i.key === 'axis.Super_Nat').auto, true);
    assert.equal(r1.items.find((i) => i.key === 'axis.Super_Nat').decision, 'pending');
    assert.deepEqual(final.entries.map((e) => e.pending), [1, 2]);

    // Unknown prefixed field aborts without writing anything.
    await assert.rejects(
      tools.get('tc_authoring_batch_decide').execute({ batchId, fields: { e0_d_axis_Theol_Cons_Lib: 'Implement', e0_d_nope: 'Implement' } }, ex),
      /unknown decision field/,
    );
    await assert.rejects(tools.get('tc_authoring_batch_decide').execute({ batchId, fields: { d_axis_Theol_Cons_Lib: 'Implement' } }, ex), /No batch field values/);
    assert.equal((await readReview(dir, key0)).items.find((i) => i.key === 'axis.Theol_Cons_Lib').decision, 'implement');

    // Failed workers are explicit; resuming with queued clears the error.
    const failed = await tools.get('tc_authoring_batch_mark').execute({ batchId, taskKey: key0, state: 'failed', error: 'source rows unavailable' }, ex);
    assert.equal(failed.entries[0].status, 'failed');
    assert.equal(failed.entries[0].error, 'source rows unavailable');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('batch_decide records entities that contributed no field values on the merged page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-batch-blank-'));
  try {
    const tools = fakeTools();
    const ex = exec(dir);
    const begun = await tools.get('tc_authoring_batch_begin').execute({ phase: 'question-hidden', entities: ['GOD_01', 'GOD_02'] }, ex);
    const batchId = begun.batchId;
    const key0 = 'question-hidden:GOD_01';
    const key1 = 'question-hidden:GOD_02';
    for (const id of ['GOD_01', 'GOD_02']) {
      await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id }, ex);
      await tools.get('tc_authoring_checklist_save').execute({ taskKey: `question-hidden:${id}`, items: hiddenItems() }, ex);
    }
    // The reviewer only touches entity 0 (one card decided); entity 1 has no fields at all.
    const decided = await tools.get('tc_authoring_batch_decide').execute({
      batchId,
      fields: { e0_d_axis_Theol_Cons_Lib: 'Implement' },
    }, ex);
    assert.equal(decided.recorded.length, 2);
    const r0 = await readReview(dir, key0);
    const r1 = await readReview(dir, key1);
    // Entity 0: card decided, other card pending, clean listed item auto-approved.
    assert.equal(r0.items.find((i) => i.key === 'axis.Theol_Cons_Lib').decision, 'implement');
    assert.equal(r0.items.find((i) => i.key === 'axis.Counter_Pro_Modern').decision, 'pending');
    assert.equal(r0.items.find((i) => i.key === 'axis.Super_Nat').decision, 'implement');
    assert.equal(r0.items.find((i) => i.key === 'axis.Super_Nat').auto, true);
    // Entity 1 (no fields submitted): its clean listed item is auto-approved, cards stay pending.
    assert.equal(r1.items.find((i) => i.key === 'axis.Super_Nat').decision, 'implement');
    assert.equal(r1.items.find((i) => i.key === 'axis.Super_Nat').auto, true);
    assert.equal(r1.items.find((i) => i.key === 'axis.Theol_Cons_Lib').decision, 'pending');
    assert.equal(r1.items.find((i) => i.key === 'axis.Counter_Pro_Modern').decision, 'pending');
    const status = await tools.get('tc_authoring_batch_get').execute({ batchId }, ex);
    assert.deepEqual(status.entries.map((e) => e.status), ['partially_decided', 'partially_decided']);
    // Saving a page with nothing typed anywhere is still a valid submission: clean listed
    // items are taken as Implement instead of the page being rejected as unmatched.
    const blank = await tools.get('tc_authoring_batch_decide').execute({ batchId, fields: {} }, ex);
    assert.equal(blank.recorded.length, 2);
    const again = await readReview(dir, key1);
    assert.equal(again.items.find((i) => i.key === 'axis.Super_Nat').decision, 'implement');
    // A field id from another batch is rejected before anything is written.
    await assert.rejects(
      tools.get('tc_authoring_batch_decide').execute({ batchId, fields: { e7_d_axis_Super_Nat: 'Implement' } }, ex),
      /No batch field values/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('batch_begin enforces the twelve-awaiting-review queue cap and keeps existing reviews intact', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-batch-queue-'));
  try {
    const tools = fakeTools();
    const ex = exec(dir);
    for (let n = 1; n <= 11; n++) {
      const id = `GOD_${String(n).padStart(2, '0')}`;
      await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id }, ex);
      await tools.get('tc_authoring_checklist_save').execute({ taskKey: `question-hidden:${id}`, items: hiddenItems() }, ex);
      await tools.get('tc_authoring_checklist_decide').execute({ taskKey: `question-hidden:${id}`, decisions: { 'axis.Theol_Cons_Lib': 'implement' } }, ex);
    }
    // 11 reviews still await a decision (the clean listed item is auto-approved,
    // the judgment-scored axis stays pending); a batch of 2 would put 13 in front.
    await assert.rejects(tools.get('tc_authoring_batch_begin').execute({ phase: 'question-hidden', entities: ['GOD_12', 'GOD_13'] }, ex), /at most 12 reviews/);
    // Resuming one pending review does not add to the queue: 10 pending outside + 2 = 12.
    const ok = await tools.get('tc_authoring_batch_begin').execute({ phase: 'question-hidden', entities: ['GOD_01', 'GOD_12'] }, ex);
    assert.equal(ok.entries.length, 2);
    assert.equal(ok.entries[0].status, 'partially_decided');
    assert.equal(ok.entries[0].itemCount, 3);
    assert.equal(MAX_AWAITING_REVIEW, 12);
    // A 13-entity batch is rejected outright.
    const tooMany = Array.from({ length: 13 }, (_, i) => `GOD_${String(i + 20).padStart(2, '0')}`);
    await assert.rejects(tools.get('tc_authoring_batch_begin').execute({ phase: 'question-hidden', entities: tooMany }, ex), /at most 12 entities/);
    // batch_mark rejects entities outside the batch and unknown states.
    await assert.rejects(tools.get('tc_authoring_batch_mark').execute({ batchId: ok.batchId, taskKey: 'question-hidden:GOD_05', state: 'running' }, ex), /not an entity/);
    await assert.rejects(tools.get('tc_authoring_batch_mark').execute({ batchId: ok.batchId, taskKey: 'question-hidden:GOD_12', state: 'failed' }, ex), /error is required/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('auto-approved review items are declared in the checklist tool output schema', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-batch-auto-'));
  try {
    const tools = fakeTools();
    const ex = exec(dir);
    await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id: 'GOD_01' }, ex);
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-hidden:GOD_01', items: hiddenItems() }, ex);
    await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-hidden:GOD_01', decisions: {} }, ex);
    const got = await tools.get('tc_authoring_checklist_get').execute({ taskKey: 'question-hidden:GOD_01' }, ex);
    const auto = got.review.items.find((it) => it.auto === true);
    assert.ok(auto);
    assert.equal(auto.decision, 'implement');
    const declared = tools.get('tc_authoring_checklist_get').output.schema.properties.review.properties.items.items.properties;
    for (const item of got.review.items) {
      for (const k of Object.keys(item)) assert.ok(Object.hasOwn(declared, k), `item property ${k} must be declared in the output schema`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('merged review pages only include entities that still have pending items', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-batch-pages-'));
  try {
    const tools = fakeTools();
    const ex = exec(dir);
    const begun = await tools.get('tc_authoring_batch_begin').execute({ phase: 'question-hidden', entities: ['GOD_01', 'GOD_02'] }, ex);
    const batchId = begun.batchId;
    for (const id of ['GOD_01', 'GOD_02']) {
      await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id }, ex);
      await tools.get('tc_authoring_checklist_save').execute({ taskKey: `question-hidden:${id}`, items: hiddenItems() }, ex);
    }
    // Entity 0: every item decided (two cards Implement, the clean listed item auto-approved).
    await tools.get('tc_authoring_batch_decide').execute({ batchId, fields: { e0_d_axis_Theol_Cons_Lib: 'Implement', e0_d_axis_Counter_Pro_Modern: 'Implement' } }, ex);
    const got = await tools.get('tc_authoring_batch_get').execute({ batchId }, ex);
    assert.deepEqual(got.entries.map((e) => e.status), ['ready_to_apply', 'partially_decided']);
    const reviews = {
      'question-hidden:GOD_01': await readReview(dir, 'question-hidden:GOD_01'),
      'question-hidden:GOD_02': await readReview(dir, 'question-hidden:GOD_02'),
    };
    const built = buildBatchPages({ id: batchId, phase: 'question-hidden', entities: begun.batch.entities }, reviews);
    assert.equal(built.pages.length, 1);
    assert.deepEqual(built.pages[0].taskKeys, ['question-hidden:GOD_02']);
    assert.deepEqual(got.pages.map((p) => p.taskKeys), [['question-hidden:GOD_02']]);
    const flat = JSON.stringify(built.pages[0].spec);
    // Field ids keep the batch-wide index (e1), so submissions route to the same entity.
    assert.ok(flat.includes('"e1_d_axis_Theol_Cons_Lib"'));
    assert.equal(flat.includes('"e0_d_axis_Theol_Cons_Lib"'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
