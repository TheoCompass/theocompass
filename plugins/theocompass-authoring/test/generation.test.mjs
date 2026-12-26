import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';
import { BRIEF_DIGEST_VERSION, ITEM_SCHEMA_TEXT, buildBrief, digestFor } from '../lib/brief.js';
import { materializeSparseItems } from '../lib/sparse.js';
import { checklistMode, deriveMode, reviewModeOf } from '../lib/mode.js';
import { autoApproveClean } from '../lib/render-checklist.js';
import { readBriefCache, readReview, reviewPath, writeReview } from '../lib/store.js';

function fakeContext(config = { baseUrl: 'http://api.test' }) {
  const tools = new Map();
  plugin.apply({ tools: { register: (tool) => tools.set(tool.name, tool) } }, config);
  return tools;
}
function makeExec(cwd) {
  return { agent: { session: { header: { cwd } } } };
}
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
function installFetch(handler) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = String(init.method ?? 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : undefined;
    const entry = { method, path: u.pathname, search: u.searchParams, body };
    calls.push(entry);
    return handler(entry, calls);
  };
  return {
    calls,
    restore() {
      globalThis.fetch = original;
    },
  };
}
function withAdminCode() {
  const previous = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  return () => {
    if (previous === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previous;
  };
}

const TWO_OPTIONS = [
  { id: 'Q_A01', answer_text: 'First view', theological_label: 'First', description: 'First description.' },
  { id: 'Q_A02', answer_text: 'Second view', theological_label: 'Second', description: 'Second description.' },
];

test('deriveMode: question-content is generate with no options and review once options exist', () => {
  assert.deepEqual(deriveMode('question-content', { options: [] }), { ok: true, mode: 'generate' });
  assert.deepEqual(deriveMode('question-content', { options: TWO_OPTIONS }), { ok: true, mode: 'review' });
});

test('deriveMode: question-hidden distinguishes default zeros from a real scoring matrix', () => {
  const zeroScored = TWO_OPTIONS.map((option) => ({
    ...option,
    scoring: Object.fromEntries(AXIS_KEYS.map((axis) => [axis, 0])),
  }));
  assert.equal(deriveMode('question-hidden', { options: [] }).ok, false);
  assert.deepEqual(deriveMode('question-hidden', { options: zeroScored, hidden_dimensions: null }), {
    ok: true,
    mode: 'generate',
  });
  const nonzero = zeroScored.map((option, index) => ({ ...option, scoring: { ...option.scoring, [AXIS_KEYS[0]]: index === 0 ? 80 : 20 } }));
  assert.equal(deriveMode('question-hidden', { options: nonzero, hidden_dimensions: null }).ok, false);
  const complete = zeroScored.map((option) => ({ ...option, scoring: { ...option.scoring, [AXIS_KEYS[0]]: 20 } }));
  const hidden = Object.fromEntries(AXIS_KEYS.map((axis) => [axis, null]));
  assert.deepEqual(deriveMode('question-hidden', { options: complete, hidden_dimensions: hidden }), {
    ok: true,
    mode: 'review',
  });
  assert.equal(deriveMode('question-hidden', { options: complete, hidden_dimensions: { [AXIS_KEYS[0]]: 50 } }).ok, false);
  const incomplete = complete.map((option, index) => {
    if (index !== 1) return option;
    const scoring = { ...option.scoring };
    delete scoring[AXIS_KEYS[1]];
    return { ...option, scoring };
  });
  assert.equal(deriveMode('question-hidden', { options: incomplete, hidden_dimensions: hidden }).ok, false);
  const anyScoredNoHidden = zeroScored.map((option, index) => ({ ...option, scoring: { ...option.scoring, [AXIS_KEYS[0]]: index === 0 ? 40 : 0 } }));
  const noHidden = deriveMode('question-hidden', { options: anyScoredNoHidden, hidden_dimensions: null });
  assert.equal(noHidden.ok, false);
  assert.match(noHidden.error, /no hidden-dimension row/);
});

test('deriveMode: denomination-data derives per question and reports blocked questions', () => {
  const question = (id, options) => ({ id, modes: { quick: true, standard: true, deep: true }, options });
  const answer = { question_id: 'Q1', answer_text: 'x', certainty: 'Certain', tolerance: 'Discerning', option_ids: ['A1'] };
  const record = {
    questions: [
      question('Q1', [{ id: 'A1', answer_text: 'x' }]),
      question('Q2', [{ id: 'B1', answer_text: 'y' }, { id: 'B2', answer_text: 'z' }]),
      question('Q3', []),
    ],
    answers: [answer],
  };
  const derived = deriveMode('denomination-data', record, 'quick');
  assert.equal(derived.ok, true);
  assert.equal(derived.mode, 'mixed');
  assert.deepEqual(derived.blockedQuestions, ['Q3']);
  assert.equal(derived.reviewQuestionCount, 1);
  assert.equal(derived.generateQuestionCount, 1);
  assert.equal(deriveMode('denomination-data', record, 'metadata').mode, 'review');
  assert.equal(
    deriveMode('denomination-data', { questions: [record.questions[1]], answers: [] }, 'quick').mode,
    'generate',
  );
});

test('generation briefs: question-content carries the 230-denomination roster and coverage rules', () => {
  const record = { id: 'NEW_01', full_text: "What is the Lord's Supper?", category_code: 'SAC', options: [] };
  const roster = [
    { id: 'DENOM_001', name: 'Catholic Church', family: 'Catholic' },
    { id: 'DENOM_002', name: 'Baptist Union', family: 'Baptist' },
  ];
  const brief = buildBrief({ phase: 'question-content', id: 'NEW_01', record, denominations: roster });
  assert.equal(brief.mode, 'generate');
  assert.deepEqual(brief.targets, ['question:text']);
  assert.deepEqual(brief.record.denominations, roster);
  assert.ok(brief.digest.some((line) => /230 denominations/.test(line)));
  assert.ok(brief.digest.some((line) => /underfitting/.test(line)));
  assert.ok(brief.digest.some((line) => /overfitting/.test(line)));
  assert.ok(brief.digest.some((line) => /option:new1\.\.newN/.test(line)));
  const review = buildBrief({ phase: 'question-content', id: 'GOD_01', record: { id: 'GOD_01', full_text: 'Q', options: TWO_OPTIONS } });
  assert.equal(review.mode, 'review');
  assert.equal(review.targets.length, 7);
  assert.ok(!review.digest.some((line) => /GENERATION mode/.test(line)));
  assert.ok(!digestFor('question-content').some((line) => /230 denominations/.test(line)));
});

test('generation sparse save: proposals declare the new options, never auto-kept', () => {
  const record = { id: 'NEW_01', full_text: 'Question wording?', category_code: 'SAC', options: [] };
  const brief = buildBrief({ phase: 'question-content', id: 'NEW_01', record, denominations: [] });
  const base = [
    { target: 'question:text', value: 'Question wording?', rationale: 'Wording already plain and accurate.' },
    { target: 'option:new1:answer_text', value: 'First answer', rationale: 'Covers the first family.', sources: [{ title: 'A source', url: 'https://example.org/a', strength: 'secondary' }] },
    { target: 'option:new1:description', value: 'Describes the first view.', rationale: 'Plain description of the view.' },
    { target: 'option:new1:theological_label', value: 'First label', rationale: 'Names the view.' },
    { target: 'option:new2:answer_text', value: 'Second answer', rationale: 'Covers the second family.' },
    { target: 'option:new2:description', value: 'Describes the second view.', rationale: 'Plain description of the view.' },
    { target: 'option:new2:theological_label', value: 'Second label', rationale: 'Names the view.' },
  ];
  const ok = materializeSparseItems(brief, base);
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.items.length, 7);
  assert.equal(ok.items[0].kind, 'keep');
  const firstOption = ok.items.find((item) => item.target === 'option:new1:answer_text');
  assert.equal(firstOption.kind, 'change');
  assert.equal(firstOption.before, null);
  assert.equal(firstOption.value, 'First answer');
  const errorsFor = (proposals) => {
    const result = materializeSparseItems(brief, proposals);
    assert.equal(result.ok, false);
    return result.errors.join('\n');
  };
  assert.match(errorsFor(base.filter((p) => p.target !== 'question:text')), /must include question:text/);
  assert.match(errorsFor(base.filter((p) => p.target !== 'option:new1:description')), /missing option:new1:description/);
  assert.match(
    errorsFor([...base, { target: 'option:new3:answer_text', value: 'Third', rationale: 'x' }].filter((p) => p.target !== 'option:new2:answer_text' && p.target !== 'option:new2:description' && p.target !== 'option:new2:theological_label')),
    /consecutive new1\.\.newN/,
  );
  assert.match(
    errorsFor(base.map((p) => (p.target === 'option:new2:answer_text' ? { ...p, value: undefined } : p))),
    /must carry a value/,
  );
  assert.match(errorsFor(base.map((p) => (p.target === 'option:new2:answer_text' ? { target: p.target, value: p.value } : p))), /need a rationale/);
  assert.match(errorsFor(base.filter((p) => !p.target.startsWith('option:new2'))), /at least 2 options/);
});

test('generation auto-approve policy: only denomination-data generation auto-approves clean listed items', () => {
  const item = (key) => ({ key, target: key, kind: 'change', score: 5, decision: 'pending', rationale: 'x' });
  const content = autoApproveClean('question-content', [item('a')], { mode: 'generate' });
  assert.deepEqual(content.autoApproved, []);
  assert.equal(content.items[0].decision, 'pending');
  const hidden = autoApproveClean('question-hidden', [item('axis:A')], { mode: 'generate' });
  assert.deepEqual(hidden.autoApproved, []);
  const denom = autoApproveClean('denomination-data', [item('answer:Q1:answer_text')], { mode: 'mixed' });
  assert.deepEqual(denom.autoApproved, ['answer:Q1:answer_text']);
  assert.equal(denom.items[0].decision, 'implement');
  const review = autoApproveClean('question-content', [item('a')], { mode: 'review' });
  assert.deepEqual(review.autoApproved, ['a']);
});

test('question-content generation: context -> sparse save -> explicit decisions -> apply creates options and citations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-content-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  let record = { id: 'NEW_01', full_text: "What is the Lord's Supper?", category_code: 'SAC', options: [] };
  const roster = { ok: true, total: 2, data: [
    { id: 'DENOM_001', name: 'Catholic Church', family: 'Catholic' },
    { id: 'DENOM_002', name: 'Baptist Union', family: 'Baptist' },
  ] };
  const sources = [];
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/denominations') return jsonResponse(roster);
    if (call.method === 'GET' && call.path === '/api/admin/questions/NEW_01') return jsonResponse({ ok: true, record });
    if (call.method === 'PATCH' && call.path === '/api/admin/questions/NEW_01') {
      const options = call.body.options.map((option, index) => ({
        id: `NEW_01_A0${index + 1}`,
        answer_text: option.answer_text,
        theological_label: option.theological_label,
        description: option.description || null,
        scoring: null,
      }));
      record = { ...record, full_text: call.body.full_text ?? record.full_text, options };
      return jsonResponse({ ok: true, record });
    }
    if (call.method === 'GET' && call.path === '/api/admin/source-refs') {
      return jsonResponse({ ok: true, refs: sources.filter((ref) => ref.row_id === call.search.get('row')) });
    }
    if (call.method === 'POST' && call.path === '/api/admin/source-refs/bulk') {
      for (const ref of call.body.refs) sources.push({ id: sources.length + 1, ...ref });
      return jsonResponse({ ok: true, refs: sources });
    }
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  try {
    const context = await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'NEW_01' }, exec);
    assert.equal(context.mode, 'generate');
    assert.deepEqual(context.targets, ['question:text']);
    assert.equal(context.record.denominations.length, 2);
    assert.match(context.summary, /Mode: GENERATE/);
    const stored = await readReview(dir, 'question-content:NEW_01');
    assert.equal(stored.mode, 'generate');
    assert.deepEqual(api.calls.map((c) => `${c.method} ${c.path}`), [
      'GET /api/admin/questions/NEW_01',
      'GET /api/admin/denominations',
    ]);

    const proposals = [
      { target: 'question:text', value: "What is the Lord's Supper?", rationale: 'Wording is already plain and accurate.' },
      { target: 'option:new1:answer_text', value: 'A memorial of Christ', rationale: 'Covers memorialist bodies.', sources: [{ title: 'Baptist confession', url: 'https://example.org/baptist', strength: 'secondary' }] },
      { target: 'option:new1:description', value: 'The bread and cup recall the cross.', rationale: 'Plain description of the memorial view.' },
      { target: 'option:new1:theological_label', value: 'Memorialist', rationale: 'Names the view.' },
      { target: 'option:new2:answer_text', value: 'A means of actual grace', rationale: 'Covers sacramental bodies.', sources: [{ title: 'A cited basis', inferred: true }] },
      { target: 'option:new2:description', value: 'The meal conveys grace to the faithful.', rationale: 'Plain description of the sacramental view.' },
      { target: 'option:new2:theological_label', value: 'Sacramental', rationale: 'Names the view.' },
    ];
    const saved = await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-content:NEW_01', proposals }, exec);
    assert.equal(saved.ok, true, saved.summary);
    assert.equal((await readReview(dir, 'question-content:NEW_01')).items.length, 7);

    const decidedOpen = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-content:NEW_01', decisions: {} }, exec);
    assert.ok(decidedOpen.review.items.every((item) => item.decision === 'pending'));
    assert.ok(!/Auto-approved/.test(decidedOpen.summary));

    const allKeys = Object.fromEntries(decidedOpen.review.items.map((item) => [item.key, 'implement']));
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-content:NEW_01', decisions: allKeys }, exec);
    assert.ok(decided.review.items.every((item) => item.decision === 'implement'));
    assert.ok(!/Auto-approved/.test(decided.summary));

    const callsBeforeDry = api.calls.length;
    const dry = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:NEW_01', dryRun: true }, exec);
    assert.equal(dry.ok, true, dry.summary);
    assert.match(dry.summary, /Would record 2 citation\(s\) on the newly generated options/);
    assert.deepEqual(api.calls.slice(callsBeforeDry).map((c) => `${c.method} ${c.path}`), ['GET /api/admin/questions/NEW_01']);

    const applied = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:NEW_01' }, exec);
    assert.equal(applied.ok, true, applied.summary);
    assert.equal(applied.applied.length, 7);
    const patch = api.calls.find((call) => call.method === 'PATCH');
    assert.deepEqual(patch.body.options, [
      { id: '', answer_text: 'A memorial of Christ', description: 'The bread and cup recall the cross.', theological_label: 'Memorialist' },
      { id: '', answer_text: 'A means of actual grace', description: 'The meal conveys grace to the faithful.', theological_label: 'Sacramental' },
    ]);
    const bulk = api.calls.find((call) => call.method === 'POST' && call.path === '/api/admin/source-refs/bulk');
    assert.deepEqual(
      bulk.body.refs.map((ref) => [ref.table_name, ref.row_id, ref.field_name, ref.url ?? null, ref.is_inferred]),
      [
        ['answer_options', 'NEW_01_A01', 'answer_text', 'https://example.org/baptist', 0],
        ['answer_options', 'NEW_01_A02', 'answer_text', null, 1],
      ],
    );
    assert.equal(sources.length, 2);
    assert.equal(applied.summary.includes('2 citation(s) recorded'), true, applied.summary);
    const after = await readReview(dir, 'question-content:NEW_01');
    assert.equal(after.mode, 'review');
    assert.equal(await readBriefCache(dir, 'question-content:NEW_01'), null);
  } finally {
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('question-hidden generation: all 12 axes must be proposed, nothing auto-approves, apply writes scoring and hidden', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-hidden-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  const zeros = Object.fromEntries(AXIS_KEYS.map((axis) => [axis, 0]));
  let record = {
    id: 'HID_01',
    full_text: 'Hidden scoring question?',
    options: [
      { id: 'HID_01_A01', answer_text: 'First view', theological_label: 'First', description: 'First description.', scoring: { ...zeros } },
      { id: 'HID_01_A02', answer_text: 'Second view', theological_label: 'Second', description: 'Second description.', scoring: { ...zeros } },
    ],
    hidden_dimensions: null,
  };
  const patches = [];
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/questions/HID_01') return jsonResponse({ ok: true, record });
    if (call.method === 'PATCH' && call.path === '/api/admin/questions/HID_01/scoring') {
      patches.push(call);
      return jsonResponse({ ok: true, record: { question_id: 'HID_01', options: [] } });
    }
    if (call.method === 'PATCH' && call.path === '/api/admin/questions/HID_01/hidden') {
      patches.push(call);
      return jsonResponse({ ok: true, record: { question_id: 'HID_01', hidden_dimensions: call.body.axes } });
    }
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  try {
    const context = await tools.get('tc_authoring_context').execute({ phase: 'question-hidden', id: 'HID_01' }, exec);
    assert.equal(context.mode, 'generate');
    assert.equal(context.targets.length, 12);
    assert.match(context.summary, /Mode: GENERATE/);
    assert.equal((await readReview(dir, 'question-hidden:HID_01')).mode, 'generate');

    const keptAxis = AXIS_KEYS[0];
    const proposals = AXIS_KEYS.map((axis) => {
      const dropped = axis !== keptAxis;
      const value = dropped
        ? { hidden: 'N/A', scoring: [{ option_id: 'HID_01_A01', score: 'N/A' }, { option_id: 'HID_01_A02', score: 'N/A' }] }
        : { hidden: 80, scoring: [{ option_id: 'HID_01_A01', score: 90 }, { option_id: 'HID_01_A02', score: 20 }] };
      return { target: `axis:${axis}`, value, rationale: dropped ? 'Options do not differ on this axis; dropped.' : 'Options sit at opposite poles with a clear gap.' };
    });
    await assert.rejects(
      () => tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-hidden:HID_01', proposals: proposals.slice(0, 11) }, exec),
      /missing axis:/,
    );
    const saved = await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-hidden:HID_01', proposals }, exec);
    assert.equal(saved.ok, true, saved.summary);
    const hiddenItems = (await readReview(dir, 'question-hidden:HID_01')).items;
    assert.equal(hiddenItems.length, 12);
    assert.ok(hiddenItems.every((item) => item.kind === 'change'));
    assert.ok(hiddenItems.every((item) => item.before.hidden === 'N/A'));

    const decidedOpen = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-hidden:HID_01', decisions: {} }, exec);
    assert.ok(decidedOpen.review.items.every((item) => item.decision === 'pending'));
    const allKeys = Object.fromEntries(decidedOpen.review.items.map((item) => [item.key, 'implement']));
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-hidden:HID_01', decisions: allKeys }, exec);
    assert.ok(decided.review.items.every((item) => item.decision === 'implement'));

    const applied = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-hidden:HID_01' }, exec);
    assert.equal(applied.ok, true, applied.summary);
    assert.equal(applied.applied.length, 12);
    assert.deepEqual(patches.map((c) => c.path), ['/api/admin/questions/HID_01/scoring', '/api/admin/questions/HID_01/hidden']);
    const scoringOption = patches[0].body.options.HID_01_A01;
    assert.equal(Object.keys(scoringOption).length, 12);
    assert.equal(scoringOption[keptAxis], 90);
    assert.equal(patches[0].body.options.HID_01_A02[keptAxis], 20);
    assert.equal(patches[1].body.axes[keptAxis], 80);
    for (const axis of AXIS_KEYS.slice(1)) {
      assert.equal(patches[0].body.options.HID_01_A01[axis], 'N/A');
      assert.equal(patches[1].body.axes[axis], 'N/A');
    }
    assert.equal((await readReview(dir, 'question-hidden:HID_01')).mode, 'review');
  } finally {
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('denomination-data generation: mixed slice reviews existing answers, generates new rows and auto-approves clean items', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-denom-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  const base = {
    denomination: {
      name: 'Test Church', family: 'Restorationist', founded_year: '1900', region_origin: 'America',
      description: 'A test body.', est_members_global: 100, is_active: true,
    },
    families: ['Restorationist', 'Catholic'],
    questions: [
      {
        id: 'GOD_01', full_text: 'Who is God?', modes: { quick: true, standard: true, deep: true },
        options: [{ id: 'GOD_01_A01', answer_text: 'One God in three persons' }, { id: 'GOD_01_A02', answer_text: 'One God alone' }],
      },
      {
        id: 'BIB_01', full_text: 'What is the Bible?', modes: { quick: true, standard: true, deep: false },
        options: [{ id: 'BIB_01_A01', answer_text: 'The inspired Word of God' }, { id: 'BIB_01_A02', answer_text: 'A human book' }],
      },
      {
        id: 'SAL_01', full_text: 'How is one saved?', modes: { quick: true, standard: false, deep: false },
        options: [],
      },
    ],
    answers: [{
      question_id: 'GOD_01', answer_text: 'One God in three persons', certainty: 'Certain', tolerance: 'Discerning', option_ids: ['GOD_01_A01'],
    }],
  };
  const patches = [];
  const storedRefs = [];
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/denominations/DENOM_001') return jsonResponse({ ok: true, data: base });
    if (call.method === 'PATCH' && call.path === '/api/admin/denominations/DENOM_001') {
      patches.push(call);
      return jsonResponse({ ok: true });
    }
    if (call.method === 'GET' && call.path === '/api/admin/source-refs') return jsonResponse({ ok: true, refs: [] });
    if (call.method === 'POST' && call.path === '/api/admin/source-refs/bulk') {
      for (const ref of call.body.refs) storedRefs.push(ref);
      return jsonResponse({ ok: true, refs: storedRefs });
    }
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  try {
    const context = await tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' }, exec);
    assert.equal(context.mode, 'mixed');
    assert.deepEqual(context.blocked_questions, ['SAL_01']);
    assert.equal(context.targets.length, 8);
    assert.ok(context.targets.includes('answer:BIB_01:answer_text'));
    assert.ok(!context.targets.some((target) => target.includes('SAL_01')));
    assert.match(context.summary, /Mode: MIXED/);
    assert.match(context.summary, /Not answerable yet/);
    assert.equal((await readReview(dir, 'denomination-data:quick:DENOM_001')).mode, 'mixed');

    const generated = [
      { target: 'answer:GOD_01:answer_text', rationale: 'Existing answer; attesting source attached.', sources: [{ title: 'Denominational catechism', url: 'https://example.org/god', strength: 'secondary' }] },
      { target: 'answer:BIB_01:answer_text', value: 'The inspired Word of God', rationale: 'Matches the body stance.', sources: [{ title: 'Statement of faith', url: 'https://example.org/faith', strength: 'primary' }] },
      { target: 'answer:BIB_01:option_ids', value: ['BIB_01_A01'], rationale: 'Selects the inspired option.', sources: [{ title: 'Statement of faith', url: 'https://example.org/faith', strength: 'primary' }] },
      { target: 'answer:BIB_01:certainty', value: 'Pretty Sure', rationale: 'The body holds this firmly.' },
      { target: 'answer:BIB_01:tolerance', value: 'Charitable', rationale: 'Allows some liberty on details.' },
    ];
    await assert.rejects(
      () => tools.get('tc_authoring_checklist_save').execute(
        { taskKey: 'denomination-data:quick:DENOM_001', proposals: generated.filter((p) => p.target !== 'answer:BIB_01:tolerance') },
        exec,
      ),
      /missing answer:BIB_01:tolerance/,
    );
    await assert.rejects(
      () => tools.get('tc_authoring_checklist_save').execute(
        { taskKey: 'denomination-data:quick:DENOM_001', proposals: generated.map((p) => (p.target === 'answer:BIB_01:certainty' ? { target: p.target, rationale: p.rationale } : p)) },
        exec,
      ),
      /must carry a value/,
    );
    const saved = await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'denomination-data:quick:DENOM_001', proposals: generated }, exec);
    assert.equal(saved.ok, true, saved.summary);
    const savedItems = (await readReview(dir, 'denomination-data:quick:DENOM_001')).items;
    assert.equal(savedItems.length, 8);
    const generatedItems = savedItems.filter((item) => item.target.startsWith('answer:BIB_01:'));
    assert.equal(generatedItems.length, 4);
    assert.ok(generatedItems.every((item) => item.kind === 'change'), JSON.stringify(generatedItems.map((i) => [i.target, i.kind, i.before, i.value])));
    assert.ok(savedItems.filter((item) => item.target.startsWith('answer:GOD_01:')).every((item) => item.kind === 'keep'));

    // No explicit decisions: the overall note is empty, so listed deterministic-clean items auto-approve.
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'denomination-data:quick:DENOM_001', decisions: {} }, exec);
    assert.equal(decided.review.items.filter((item) => item.decision === 'implement').length, 8);
    assert.match(decided.summary, /Auto-approved 8 deterministic-clean listed item\(s\)/);

    const applied = await tools.get('tc_authoring_apply').execute({ taskKey: 'denomination-data:quick:DENOM_001' }, exec);
    assert.equal(applied.ok, true, applied.summary);
    assert.equal(applied.applied.length, 8);
    assert.equal(patches.length, 1);
    const rows = patches[0].body.answers;
    assert.deepEqual(rows.map((row) => row.question_id), ['BIB_01', 'GOD_01']);
    assert.deepEqual(rows[0], {
      question_id: 'BIB_01',
      answer_text: 'The inspired Word of God',
      certainty: 'Pretty Sure',
      tolerance: 'Charitable',
      option_ids: ['BIB_01_A01'],
    });
    assert.deepEqual(rows[1], {
      question_id: 'GOD_01',
      answer_text: 'One God in three persons',
      certainty: 'Certain',
      tolerance: 'Discerning',
      option_ids: ['GOD_01_A01'],
    });
    assert.equal(patches[0].body.denomination, undefined);
    assert.deepEqual(
      storedRefs.map((ref) => [ref.table_name, ref.row_id, ref.field_name, ref.url ?? null]).sort(),
      [
        ['denomination_answers', 'DENOM_001|BIB_01', 'answer', 'https://example.org/faith'],
        ['denomination_answers', 'DENOM_001|GOD_01', 'answer', 'https://example.org/god'],
      ],
    );
    assert.equal((await readReview(dir, 'denomination-data:quick:DENOM_001')).mode, 'review');
  } finally {
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('deferred citation failure: retry resumes citations on the already-created options', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-retry-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  let record = { id: 'NEW_01', full_text: 'A question?', category_code: 'SAC', options: [] };
  const sources = [];
  let failCitation = true;
  let patchCount = 0;
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/denominations') return jsonResponse({ ok: true, total: 0, data: [] });
    if (call.method === 'GET' && call.path === '/api/admin/questions/NEW_01') return jsonResponse({ ok: true, record });
    if (call.method === 'PATCH' && call.path === '/api/admin/questions/NEW_01') {
      patchCount += 1;
      const options = call.body.options.map((option, index) => ({
        id: `NEW_01_A0${index + 1}`,
        answer_text: option.answer_text,
        theological_label: option.theological_label,
        description: option.description || null,
        scoring: null,
      }));
      record = { ...record, full_text: call.body.full_text ?? record.full_text, options };
      return jsonResponse({ ok: true, record });
    }
    if (call.method === 'GET' && call.path === '/api/admin/source-refs') {
      return jsonResponse({ ok: true, refs: sources.filter((ref) => ref.row_id === call.search.get('row')) });
    }
    if (call.method === 'POST' && call.path === '/api/admin/source-refs/bulk') {
      if (failCitation) return jsonResponse({ ok: false, error: 'temporary citation outage' }, 503);
      for (const ref of call.body.refs) sources.push({ id: sources.length + 1, ...ref });
      return jsonResponse({ ok: true, refs: sources });
    }
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  try {
    await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'NEW_01' }, exec);
    const proposals = [
      { target: 'question:text', value: 'A question?', rationale: 'Plain wording.' },
      { target: 'option:new1:answer_text', value: 'First answer', rationale: 'Covers the first view.', sources: [{ title: 'A source', url: 'https://example.org/a', strength: 'secondary' }] },
      { target: 'option:new1:description', value: 'First description.', rationale: 'Plain description.' },
      { target: 'option:new1:theological_label', value: 'First', rationale: 'Names the view.' },
      { target: 'option:new2:answer_text', value: 'Second answer', rationale: 'Covers the second view.', sources: [{ title: 'Another source', url: 'https://example.org/b', strength: 'secondary' }] },
      { target: 'option:new2:description', value: 'Second description.', rationale: 'Plain description.' },
      { target: 'option:new2:theological_label', value: 'Second', rationale: 'Names the view.' },
    ];
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-content:NEW_01', proposals }, exec);
    const items = (await readReview(dir, 'question-content:NEW_01')).items;
    const decisions = Object.fromEntries(items.map((item) => [item.key, 'implement']));
    await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-content:NEW_01', decisions }, exec);

    const first = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:NEW_01' }, exec);
    assert.equal(first.ok, false);
    assert.match(first.summary, /citations are still pending/);
    assert.match(first.summary, /re-run tc_authoring_apply/);
    assert.equal(sources.length, 0);
    const midway = await readReview(dir, 'question-content:NEW_01');
    assert.equal(midway.mode, 'generate');
    assert.ok(midway.pending_sources);
    assert.ok(midway.items.every((item) => item.appliedAt === null));
    assert.equal(patchCount, 1);

    failCitation = false;
    const retry = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:NEW_01' }, exec);
    assert.equal(retry.ok, true, retry.summary);
    assert.match(retry.summary, /already written by the earlier apply/);
    assert.equal(retry.applied.length, 7);
    assert.equal(patchCount, 1, 'retry must not send the data PATCH again');
    assert.equal(sources.length, 2);
    const done = await readReview(dir, 'question-content:NEW_01');
    assert.equal(done.mode, 'review');
    assert.equal(done.pending_sources, undefined);
    assert.ok(done.items.every((item) => typeof item.appliedAt === 'string'));
  } finally {
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('generation checklist rendering: every generated item is a card with controls, no plain list', async () => {
  const { buildChecklistSpec } = await import('../lib/render-checklist.js');
  const item = (target, score = 5) => ({
    key: `option.${target}`,
    target,
    label: target,
    kind: 'change',
    score,
    before: null,
    value: 'Generated value',
    rationale: 'Covers a distinct group of denominations.',
    sources: [],
    decision: 'pending',
    appliedAt: null,
    comment: '',
  });
  const review = {
    taskKey: 'question-content:NEW_02',
    phase: 'question-content',
    id: 'NEW_02',
    mode: 'generate',
    items: [item('question:text', 1), item('option:new1:answer_text'), item('option:new1:description'), item('option:new2:answer_text'), item('option:new2:theological_label', 2)],
  };
  const spec = buildChecklistSpec(review, { idPrefix: '' });
  const cards = spec.items.filter((node) => node.type === 'card');
  assert.equal(cards.length, review.items.length);
  assert.equal(spec.items.some((node) => node.type === 'list'), false);
  for (const card of cards) {
    const controls = card.items.filter((node) => node.type === 'segmented-control');
    assert.equal(controls.length, 1);
    assert.deepEqual(controls[0].options, ['Implement', 'Not implement']);
  }
  const text = spec.items.filter((node) => node.type === 'text').map((node) => node.content).join('\n');
  assert.match(text, /every generated item needs your explicit Implement/);
  assert.match(text, /nothing is auto-approved/i);
  assert.doesNotMatch(text, /taken as Implement when you submit/);
  assert.doesNotMatch(text, /Listed items are recorded as Implement/);
});

test('unbound generation review: full-items save derives generate and never auto-approves', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-unbound-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  try {
    await tools.get('tc_authoring_begin').execute({ phase: 'question-content', id: 'NEW_03' }, exec);
    const items = [
      { key: 'question.text', target: 'question:text', value: 'A generated question?', before: null, rationale: 'Plain wording.', score: 5, kind: 'change' },
      { key: 'new1.answer_text', target: 'option:new1:answer_text', value: 'First answer', before: null, rationale: 'First view.', score: 5, kind: 'change' },
      { key: 'new1.description', target: 'option:new1:description', value: 'First description.', before: null, rationale: 'Describes first view.', score: 5, kind: 'change' },
      { key: 'new1.theological_label', target: 'option:new1:theological_label', value: 'First', before: null, rationale: 'Names first view.', score: 5, kind: 'change' },
      { key: 'new2.answer_text', target: 'option:new2:answer_text', value: 'Second answer', before: null, rationale: 'Second view.', score: 5, kind: 'change' },
      { key: 'new2.description', target: 'option:new2:description', value: 'Second description.', before: null, rationale: 'Describes second view.', score: 5, kind: 'change' },
      { key: 'new2.theological_label', target: 'option:new2:theological_label', value: 'Second', before: null, rationale: 'Names second view.', score: 5, kind: 'change' },
    ];
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-content:NEW_03', items }, exec);
    assert.equal((await readReview(dir, 'question-content:NEW_03')).mode, 'generate');
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-content:NEW_03', decisions: {} }, exec);
    assert.ok(decided.review.items.every((item) => item.decision === 'pending'));
    assert.ok(decided.review.items.every((item) => item.auto !== true));
    assert.doesNotMatch(decided.summary, /Auto-approved/);
    assert.match(decided.summary, /\[mode: generate\]/);
  } finally {
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('all-blocked denomination slice reports blocked generation, not review of stored data', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-blocked-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  const record = {
    denomination: { name: 'Blocked Test', family: 'Test', founded_year: '', region_origin: '', description: '', est_members_global: null, is_active: true },
    families: ['Test'],
    questions: [
      { id: 'Q_ONE', full_text: 'One option only?', modes: { quick: true, standard: true, deep: true }, options: [{ id: 'Q_ONE_A1', answer_text: 'Only', theological_label: 'Only' }] },
      { id: 'Q_NONE', full_text: 'No options yet?', modes: { quick: true, standard: true, deep: true }, options: [] },
    ],
    answers: [],
  };
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/denominations/DENOM_999') return jsonResponse({ ok: true, data: record });
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  try {
    const derived = deriveMode('denomination-data', record, 'quick');
    assert.equal(derived.mode, 'generate');
    assert.equal(derived.generateQuestionCount, 0);
    assert.deepEqual(derived.blockedQuestions, ['Q_ONE', 'Q_NONE']);
    const context = await tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_999', scope: 'quick' }, exec);
    assert.equal(context.mode, 'generate');
    assert.match(context.summary, /Mode: GENERATE \(blocked\)/);
    assert.match(context.summary, /fewer than 2 answer options/);
    assert.doesNotMatch(context.summary, /stored data already exists/);
    assert.deepEqual(context.targets, []);
  } finally {
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('unbound hidden generation: generated axis template derives generate, renders cards and never auto-approves', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-unbound-hidden-'));
  const tools = fakeContext();
  const exec = makeExec(dir);
  try {
    await tools.get('tc_authoring_begin').execute({ phase: 'question-hidden', id: 'HID_04' }, exec);
    const template = () => ({
      hidden: 'N/A',
      scoring: [
        { option_id: 'HID_04_A01', score: 'N/A' },
        { option_id: 'HID_04_A02', score: 'N/A' },
      ],
    });
    const items = AXIS_KEYS.map((axis) => {
      const before = template();
      const value =
        axis === AXIS_KEYS[0]
          ? { hidden: 80, scoring: [{ option_id: 'HID_04_A01', score: 90 }, { option_id: 'HID_04_A02', score: 20 }] }
          : before;
      return { key: `axis.${axis}`, target: `axis:${axis}`, label: axis, kind: 'change', score: 3, before, value, rationale: 'Scores the options on this axis.', sources: ['internal'] };
    });
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-hidden:HID_04', items }, exec);
    const saved = await readReview(dir, 'question-hidden:HID_04');
    assert.equal(saved.mode, 'generate');
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-hidden:HID_04', decisions: {} }, exec);
    assert.ok(decided.review.items.every((item) => item.decision === 'pending'));
    assert.ok(decided.review.items.every((item) => item.auto !== true));
    assert.doesNotMatch(decided.summary, /Auto-approved/);
    const { buildChecklistSpec } = await import('../lib/render-checklist.js');
    const spec = buildChecklistSpec(saved, { idPrefix: '' });
    const cards = spec.items.filter((node) => node.type === 'card');
    assert.equal(cards.length, 12);
    assert.equal(spec.items.some((node) => node.type === 'list'), false);
    for (const card of cards) {
      const controls = card.items.filter((node) => node.type === 'segmented-control');
      assert.equal(controls.length, 1);
      assert.deepEqual(controls[0].options, ['Implement', 'Not implement']);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('placeholder checklist overrides a cached review brief: incomplete generation is rejected and complete saves as generate', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-stale-brief-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  const record = { id: 'NEW_05', full_text: 'Cached question?', category_code: 'SAC', options: TWO_OPTIONS };
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/questions/NEW_05') return jsonResponse({ ok: true, record });
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  try {
    const context = await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'NEW_05' }, exec);
    assert.equal(context.mode, 'review');
    assert.equal((await readBriefCache(dir, 'question-content:NEW_05')).mode, 'review');
    const q = { key: 'question.text', target: 'question:text', kind: 'keep', before: record.full_text, value: record.full_text, rationale: 'Plain wording.', score: 3 };
    const partial = [
      q,
      { key: 'new1.answer_text', target: 'option:new1:answer_text', kind: 'change', before: null, value: 'First answer', rationale: 'First view.', score: 3 },
    ];
    await assert.rejects(
      () => tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-content:NEW_05', items: partial }, exec),
      /generation is incomplete/,
    );
    const complete = [q];
    for (const n of [1, 2]) {
      for (const [field, value] of [
        ['answer_text', `Answer ${n}`],
        ['description', `Description ${n}.`],
        ['theological_label', `Label${n}`],
      ]) {
        complete.push({ key: `new${n}.${field}`, target: `option:new${n}:${field}`, kind: 'change', before: null, value, rationale: 'Generated value.', score: 3 });
      }
    }
    const saved = await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-content:NEW_05', items: complete }, exec);
    assert.equal(saved.ok, true, saved.summary);
    assert.equal((await readReview(dir, 'question-content:NEW_05')).mode, 'generate');
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-content:NEW_05', decisions: {} }, exec);
    assert.ok(decided.review.items.every((item) => item.decision === 'pending'));
  } finally {
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('pending-citation persistence failure is reported honestly, not as a retryable write', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-persist-fail-'));
  const restoreEnv = withAdminCode();
  const tools = fakeContext();
  const exec = makeExec(dir);
  let record = { id: 'NEW_09', full_text: 'A question?', category_code: 'SAC', options: [] };
  let patchCount = 0;
  const api = installFetch((call) => {
    if (call.method === 'GET' && call.path === '/api/admin/denominations') return jsonResponse({ ok: true, total: 0, data: [] });
    if (call.method === 'GET' && call.path === '/api/admin/questions/NEW_09') return jsonResponse({ ok: true, record });
    if (call.method === 'PATCH' && call.path === '/api/admin/questions/NEW_09') {
      patchCount += 1;
      const options = call.body.options.map((option, index) => ({
        id: `NEW_09_A0${index + 1}`,
        answer_text: option.answer_text,
        theological_label: option.theological_label,
        description: option.description || null,
        scoring: null,
      }));
      record = { ...record, full_text: call.body.full_text ?? record.full_text, options };
      return jsonResponse({ ok: true, record });
    }
    if (call.method === 'POST' && call.path === '/api/admin/source-refs/bulk') return jsonResponse({ ok: true, refs: [] });
    return jsonResponse({ ok: false, error: `unexpected ${call.method} ${call.path}` }, 404);
  });
  const reviewFile = reviewPath(dir, 'question-content:NEW_09');
  try {
    await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'NEW_09' }, exec);
    const proposals = [
      { target: 'question:text', value: 'A question?', rationale: 'Plain wording.' },
      { target: 'option:new1:answer_text', value: 'First answer', rationale: 'Covers the first view.', sources: [{ title: 'A source', url: 'https://example.org/a', strength: 'secondary' }] },
      { target: 'option:new1:description', value: 'First description.', rationale: 'Plain description.' },
      { target: 'option:new1:theological_label', value: 'First', rationale: 'Names the view.' },
      { target: 'option:new2:answer_text', value: 'Second answer', rationale: 'Covers the second view.' },
      { target: 'option:new2:description', value: 'Second description.', rationale: 'Plain description.' },
      { target: 'option:new2:theological_label', value: 'Second', rationale: 'Names the view.' },
    ];
    await tools.get('tc_authoring_checklist_save').execute({ taskKey: 'question-content:NEW_09', proposals }, exec);
    const items = (await readReview(dir, 'question-content:NEW_09')).items;
    const decisions = Object.fromEntries(items.map((item) => [item.key, 'implement']));
    await tools.get('tc_authoring_checklist_decide').execute({ taskKey: 'question-content:NEW_09', decisions }, exec);
    await chmod(reviewFile, 0o444);
    const applied = await tools.get('tc_authoring_apply').execute({ taskKey: 'question-content:NEW_09' }, exec);
    assert.equal(applied.ok, false);
    assert.equal(applied.applied.length, 0);
    assert.match(applied.summary, /pending citation state could not be saved/);
    assert.match(applied.summary, /inspect the saved record before retrying/);
    assert.doesNotMatch(applied.summary, /re-run tc_authoring_apply to retry/);
    assert.equal(patchCount, 1, 'the data write already happened once');
    const review = await readReview(dir, 'question-content:NEW_09');
    assert.equal(review.pending_sources, undefined);
    assert.ok(review.items.every((item) => item.appliedAt === null));
  } finally {
    await chmod(reviewFile, 0o644).catch(() => {});
    api.restore();
    restoreEnv();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a persisted all-N/A hidden matrix stays in review mode and keeps auto-approval', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-gen-na-'));
  try {
    const axes = Object.fromEntries(AXIS_KEYS.map((axis) => [axis, 'N/A']));
    const scoring = [{ option_id: 'HID_06_A01', score: 'N/A' }];
    const items = AXIS_KEYS.map((axis, index) => ({
      key: `axis:${axis}`,
      target: `axis:${axis}`,
      label: `Hidden axis ${axis}`,
      kind: 'change',
      before: { hidden: 'N/A', scoring },
      value: { hidden: 'N/A', scoring },
      rationale: 'Nothing hidden on this axis.',
      sources: ['internal'],
      score: 3,
      decision: 'pending',
      appliedAt: null,
    }));
    const review = { taskKey: 'question-hidden:HID_06', phase: 'question-hidden', mode: 'review', items };
    assert.equal(reviewModeOf(review), 'review');
    assert.equal(checklistMode('question-hidden', items, { mode: 'review' }).effectiveMode, 'review');
    assert.equal(checklistMode('question-hidden', items, null, 'review').effectiveMode, 'review');
    assert.equal(checklistMode('question-hidden', items, null).effectiveMode, 'generate');
    await writeReview(dir, review);
    const tools = fakeContext();
    const decided = await tools.get('tc_authoring_checklist_decide').execute({ taskKey: review.taskKey, decisions: {} }, makeExec(dir));
    const saved = await readReview(dir, review.taskKey);
    assert.equal(saved.mode, 'review');
    assert.ok(decided.ok);
    assert.ok(saved.items.every((item) => item.decision === 'implement' && item.auto === true), JSON.stringify(decided));
    assert.equal(reviewModeOf(saved), 'review');
    assert.deepEqual(autoApproveClean('question-hidden', items, { mode: 'generate' }).autoApproved, []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
