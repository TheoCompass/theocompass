import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';
import { preflightPlan } from '../lib/preflight.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';

const change = (target, value = 'x', extra = {}) => ({ target, value, kind: 'change', ...extra });

test('preflight content: only targets being changed can block the apply', () => {
  const record = {
    full_text: 'Which statement fits?',
    options: [
      { id: 'A1', answer_text: 'One God in three persons', theological_label: 'Trinitarian', description: 'Short enough.' },
      { id: 'A2', answer_text: 'One God in three modes', theological_label: 'Modalist', description: 'Short enough.' },
    ],
  };
  // Plan keeps A2's pre-existing technical word in its label (labels are exempt)
  // and introduces a banned term in A1's answer text.
  const plan = {
    ok: true,
    body: {
      full_text: 'Which statement fits?',
      options: [
        { id: 'A1', answer_text: 'Saved by transubstantiation alone', theological_label: 'Trinitarian', description: 'Short enough.' },
        { id: 'A2', answer_text: 'One God in three modes', theological_label: 'Modalist', description: 'Short enough.' },
      ],
    },
  };
  const blocked = preflightPlan({
    phase: 'question-content',
    record,
    plan,
    changeItems: [change('option:A1:answer_text')],
  });
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].rule, 'authoring_technical_word');
  assert.equal(blocked[0].target, 'option:A1:answer_text');

  // A pre-existing violation on an untouched option does not block an unrelated change.
  const stale = {
    ok: true,
    body: { ...plan.body, options: plan.body.options.map((o) => (o.id === 'A2' ? { ...o, answer_text: 'One God in three modes by homoousios' } : { ...o, answer_text: 'One God, three persons' })) },
  };
  const allowed = preflightPlan({
    phase: 'question-content',
    record,
    plan: stale,
    changeItems: [change('option:A1:answer_text')],
  });
  assert.deepEqual(allowed, []);

  // A plan that drops to a single option is blocked (options structural target).
  const thin = {
    ok: true,
    body: { full_text: 'Q?', options: [{ id: 'A1', answer_text: 'Short', theological_label: 'L', description: 'Short.' }] },
  };
  const structural = preflightPlan({ phase: 'question-content', record, plan: thin, changeItems: [change('question:text')] });
  assert.deepEqual(structural.map((f) => f.rule), ['authoring_option_count']);
});

function hiddenRecord() {
  const scoring = Object.fromEntries(AXIS_KEYS.map((axis) => [axis, axis === AXIS_KEYS[0] ? 50 : axis === AXIS_KEYS[1] ? 'N/A' : 40]));
  return {
    options: [
      { id: 'A1', scoring: { ...scoring, [AXIS_KEYS[0]]: 20, [AXIS_KEYS[2]]: 10, [AXIS_KEYS[3]]: 70 } },
      { id: 'A2', scoring: { ...scoring, [AXIS_KEYS[0]]: 80, [AXIS_KEYS[2]]: 20, [AXIS_KEYS[3]]: 60 } },
    ],
    hidden_dimensions: Object.fromEntries(AXIS_KEYS.map((axis) => [axis, axis === AXIS_KEYS[0] ? 50 : axis === AXIS_KEYS[1] ? 'N/A' : 40])),
  };
}

function hiddenPlan(matrix, axes) {
  return {
    ok: true,
    requests: [
      { method: 'PATCH', path: '/api/admin/questions/Q/scoring', body: { options: matrix } },
      { method: 'PATCH', path: '/api/admin/questions/Q/hidden', body: { axes } },
    ],
  };
}

test('preflight hidden: a changed axis is re-checked against the state the plan produces', () => {
  const record = hiddenRecord();
  const matrix = {
    A1: Object.fromEntries(AXIS_KEYS.map((axis) => [axis, record.options[0].scoring[axis]])),
    A2: Object.fromEntries(AXIS_KEYS.map((axis) => [axis, record.options[1].scoring[axis]])),
  };
  const axes = { ...record.hidden_dimensions };
  // Make the changed axis all-tied and the other changed axis N/A-mismatched.
  matrix.A1[AXIS_KEYS[0]] = 40;
  matrix.A2[AXIS_KEYS[0]] = 40;
  axes[AXIS_KEYS[0]] = 55;
  matrix.A1[AXIS_KEYS[2]] = 'N/A';
  const plan = hiddenPlan(matrix, axes);
  const blocked = preflightPlan({
    phase: 'question-hidden',
    record,
    plan,
    changeItems: [change(`axis:${AXIS_KEYS[0]}`), change(`axis:${AXIS_KEYS[2]}`)],
  });
  const rules = blocked.map((f) => f.rule).sort();
  assert.deepEqual(rules, ['authoring_axis_all_tied', 'authoring_axis_n_a_mismatch']);
  assert.equal(blocked.every((f) => f.target === `axis:${AXIS_KEYS[0]}` || f.target === `axis:${AXIS_KEYS[2]}`), true);

  // A changed axis that stays valid passes even if the record carries an
  // unrelated pre-existing tied axis (AXIS_KEYS[4] is tied in this record).
  const fine = hiddenPlan(
    {
      A1: { ...matrix.A1, [AXIS_KEYS[0]]: 40, [AXIS_KEYS[2]]: 30 },
      A2: { ...matrix.A2, [AXIS_KEYS[0]]: 80 },
    },
    { ...axes, [AXIS_KEYS[0]]: 50, [AXIS_KEYS[2]]: 40 },
  );
  // restore valid values for the record's pre-existing tied axis so only the
  // deliberate staging matters; first assert the untouched tied axis is filtered
  const unchanged = preflightPlan({
    phase: 'question-hidden',
    record,
    plan: fine,
    changeItems: [change(`axis:${AXIS_KEYS[0]}`), change(`axis:${AXIS_KEYS[2]}`)],
  });
  assert.deepEqual(unchanged, []);
});

test('preflight denomination: profile and answer rules on the proposed state', () => {
  const record = {
    denomination: {
      id: 'DENOM_001',
      name: 'Apostolic Church',
      family: 'Restorationist',
      founded_year: '33',
      region_origin: 'Jerusalem',
      description: 'Old description.',
      est_members_global: null,
      is_active: false,
    },
    families: ['Restorationist'],
    answers: [{ question_id: 'Q1', answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1'] }],
    questions: [{ id: 'Q1', options: [{ id: 'O1' }, { id: 'O2' }], modes: {} }],
  };
  const planBody = (over = {}) => ({
    ok: true,
    method: 'PATCH',
    path: '/api/admin/denominations/DENOM_001',
    body: { ...over },
  });
  // Family change to an unknown family.
  let out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ family: 'Made Up' }),
    changeItems: [change('denomination:family')],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['denomination_family_known']);
  // Active without a description (profile changed, description untouched).
  out = preflightPlan({
    phase: 'denomination-data',
    record: { ...record, denomination: { ...record.denomination, description: '' } },
    plan: planBody({ is_active: true }),
    changeItems: [change('denomination:is_active')],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['active_description_empty']);

  const answer = (over) => ({
    question_id: 'Q1', answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1'], ...over,
  });
  // Changing certainty of a blank-answer row into an invalid silence pair.
  const blankRecord = { ...record, answers: [{ ...answer({ answer_text: '', option_ids: [], certainty: 'Not Sure', tolerance: 'Discerning' }) }] };
  out = preflightPlan({
    phase: 'denomination-data',
    record: blankRecord,
    plan: planBody({ answers: [answer({ answer_text: '', option_ids: [], certainty: 'Leaning', tolerance: 'Discerning' })] }),
    changeItems: [change('answer:Q1:certainty')],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['authoring_silence_pair']);
  // A valid silence change passes.
  out = preflightPlan({
    phase: 'denomination-data',
    record: blankRecord,
    plan: planBody({ answers: [answer({ answer_text: '', option_ids: [], certainty: 'Certain', tolerance: 'Opposed' })] }),
    changeItems: [change('answer:Q1:certainty'), change('answer:Q1:tolerance')],
    allItems: [
      change('answer:Q1:answer_text', '', { sources: [{ title: 'Denominational statement', url: 'https://example.org/a', strength: 'primary' }] }),
    ],
    scope: 'all',
  });
  assert.deepEqual(out, []);
  // Findings on a question that is not being changed are filtered out.
  out = preflightPlan({
    phase: 'denomination-data',
    record: { ...record, answers: [answer({ certainty: 'Leaning', tolerance: 'Discerning' })] },
    plan: planBody({ description: 'New description.' }),
    changeItems: [change('denomination:description')],
    scope: 'all',
  });
  assert.deepEqual(out, []);
  // Every answered row needs a citable source on its answer items; a title-only
  // rule reference is not a citation.
  const answerCitation = { sources: [{ title: 'Denominational statement', url: 'https://example.org/a' }] };
  const split = answer({ option_ids: ['O1', 'O2'] });
  out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ answers: [split] }),
    changeItems: [change('answer:Q1:option_ids', ['O1', 'O2'])],
    allItems: [change('answer:Q1:option_ids', ['O1', 'O2'], { sources: [] })],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['authoring_split_evidence', 'authoring_answer_uncited']);
  // Evidence placed on a certainty/tolerance item is not answer evidence: the
  // split still lacks sources and the answer is still uncited.
  out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ answers: [split] }),
    changeItems: [change('answer:Q1:option_ids', ['O1', 'O2'])],
    allItems: [
      change('answer:Q1:option_ids', ['O1', 'O2'], { sources: [] }),
      change('answer:Q1:certainty', 'Certain', { sources: [{ title: 'Denominational statement', url: 'https://example.org/a' }] }),
    ],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['authoring_split_evidence', 'authoring_answer_uncited']);
  // A title-only rule reference is a working note, not a stored citation.
  out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ answers: [split] }),
    changeItems: [change('answer:Q1:option_ids', ['O1', 'O2'])],
    allItems: [
      change('answer:Q1:option_ids', ['O1', 'O2'], { sources: [{ title: 'Rule §3.3' }] }),
    ],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['authoring_split_evidence', 'authoring_answer_uncited']);
  // Citable evidence on the answer's option_ids item clears both rules.
  out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ answers: [split] }),
    changeItems: [change('answer:Q1:option_ids', ['O1', 'O2'])],
    allItems: [change('answer:Q1:option_ids', ['O1', 'O2'], answerCitation)],
    scope: 'all',
  });
  assert.deepEqual(out, []);
  // An inferred basis ({title, inferred: true}) is a citable source too; a
  // filled answer item on the answer_text side also clears the rule.
  out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ answers: [{ ...answer({ option_ids: ['O1', 'O2'] }) }] }),
    changeItems: [change('answer:Q1:answer_text')],
    allItems: [
      change('answer:Q1:answer_text', 'One view', { sources: [{ title: 'Inferred from early records', inferred: true }] }),
    ],
    scope: 'all',
  });
  assert.deepEqual(out, []);
  // A silence row (blank answer, empty option_ids) must be explained with a
  // citable source on its answer items.
  out = preflightPlan({
    phase: 'denomination-data',
    record: blankRecord,
    plan: planBody({ answers: [answer({ answer_text: '', option_ids: [], certainty: 'Certain', tolerance: 'Opposed' })] }),
    changeItems: [change('answer:Q1:certainty'), change('answer:Q1:tolerance')],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['authoring_silence_uncited']);
  const silenceCited = [
    change('answer:Q1:answer_text', '', { sources: [answerCitation.sources[0]] }),
  ];
  out = preflightPlan({
    phase: 'denomination-data',
    record: blankRecord,
    plan: planBody({ answers: [answer({ answer_text: '', option_ids: [], certainty: 'Certain', tolerance: 'Opposed' })] }),
    changeItems: [change('answer:Q1:certainty'), change('answer:Q1:tolerance')],
    allItems: silenceCited,
    scope: 'all',
  });
  assert.deepEqual(out, []);
  // The certainty cap applies to a silence too: a hostile silence (Certain +
  // Opposed) backed only by a secondary source is refused at apply preflight.
  out = preflightPlan({
    phase: 'denomination-data',
    record: blankRecord,
    plan: planBody({ answers: [answer({ answer_text: '', option_ids: [], certainty: 'Certain', tolerance: 'Opposed' })] }),
    changeItems: [change('answer:Q1:certainty'), change('answer:Q1:tolerance')],
    allItems: [
      change('answer:Q1:answer_text', '', { sources: [{ title: 'Credible survey', url: 'https://example.org/v', strength: 'secondary' }] }),
      change('answer:Q1:option_ids', []),
      change('answer:Q1:certainty', 'Certain'),
      change('answer:Q1:tolerance', 'Opposed'),
    ],
    scope: 'all',
  });
  assert.deepEqual(out.map((f) => f.rule), ['authoring_certainty_cap']);
  // An apathetic silence (Not Sure + Discerning) never trips the cap.
  out = preflightPlan({
    phase: 'denomination-data',
    record: blankRecord,
    plan: planBody({ answers: [answer({ answer_text: '', option_ids: [], certainty: 'Not Sure', tolerance: 'Discerning' })] }),
    changeItems: [change('answer:Q1:certainty')],
    allItems: [
      change('answer:Q1:answer_text', '', { sources: [{ title: 'Credible survey', url: 'https://example.org/v', strength: 'secondary' }] }),
      change('answer:Q1:option_ids', []),
      change('answer:Q1:certainty', 'Not Sure'),
      change('answer:Q1:tolerance', 'Discerning'),
    ],
    scope: 'all',
  });
  assert.deepEqual(out, []);
  // Metadata scope ignores answer rows entirely.
  out = preflightPlan({
    phase: 'denomination-data',
    record,
    plan: planBody({ description: 'New description.' }),
    changeItems: [change('denomination:description')],
    scope: 'metadata',
  });
  assert.deepEqual(out, []);
});

/** Build the plugin's tools over a fake fetch for integration tests. */
function integrationRig(record) {
  const tools = new Map();
  plugin.apply({ tools: { register: (tool) => tools.set(tool.name, tool) } }, { baseUrl: 'http://api.test' });
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    if (method === 'GET') {
      return new Response(JSON.stringify({ ok: true, data: record }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return {
    tools,
    calls,
    exec: { agent: { session: { header: { cwd: null } } } },
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

function denominationChecklist(record, overrides = {}) {
  const items = [];
  for (const [field, value] of Object.entries(record.denomination)) {
    if (field === 'id') continue;
    const next = overrides[`denomination:${field}`] ?? value;
    items.push({
      key: `denom.${field}`,
      target: `denomination:${field}`,
      label: field,
      before: value,
      value: next,
      rationale: 'Rule §3.',
      score: 6,
      sources: [{ title: 'Denominational profile', url: 'https://example.org/denom' }],
    });
  }
  for (const answer of record.answers) {
    for (const field of ['answer_text', 'certainty', 'tolerance', 'option_ids']) {
      const before = answer[field];
      const next = overrides[`answer:${answer.question_id}:${field}`] ?? before;
      items.push({
        key: `answer.${answer.question_id}.${field}`,
        target: `answer:${answer.question_id}:${field}`,
        label: `${answer.question_id} ${field}`,
        before,
        value: next,
        rationale: 'Rule §3.',
        score: 6,
        sources:
          field === 'answer_text' || field === 'option_ids'
            ? [{ title: 'Denominational statement', url: 'https://example.org/statement', strength: 'primary' }]
            : [],
      });
    }
  }
  return items;
}

test('apply blocks a denomination change that would leave an active row without a description', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-preflight-'));
  const previous = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const record = {
    denomination: {
      id: 'DENOM_001',
      name: 'Apostolic Church',
      family: 'Restorationist',
      founded_year: '33',
      region_origin: 'Jerusalem',
      description: '',
      est_members_global: null,
      is_active: false,
    },
    families: ['Restorationist'],
    answers: [{ question_id: 'Q1', answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1'] }],
    questions: [{ id: 'Q1', options: [{ id: 'O1' }, { id: 'O2' }], modes: { quick: true } }],
  };
  const rig = integrationRig(record);
  try {
    const exec = { agent: { session: { header: { cwd: dir } } } };
    await rig.tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' }, exec);
    const items = denominationChecklist(record, { 'denomination:is_active': true });
    await rig.tools.get('tc_authoring_checklist_save').execute({ taskKey: 'denomination-data:quick:DENOM_001', items }, exec);
    await rig.tools.get('tc_authoring_checklist_decide').execute(
      { taskKey: 'denomination-data:quick:DENOM_001', decisions: { 'denom.is_active': 'implement' } },
      exec,
    );
    const res = await rig.tools.get('tc_authoring_apply').execute({ taskKey: 'denomination-data:quick:DENOM_001' }, exec);
    assert.equal(res.ok, false);
    assert.match(res.summary, /rule violation/);
    assert.equal(res.errors[0].key, 'denomination:description');
    assert.match(res.errors[0].message, /\[active_description_empty\]/);
    assert.equal(rig.calls.filter((c) => c.method === 'PATCH').length, 0);
  } finally {
    rig.restore();
    if (previous === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previous;
    await rm(dir, { recursive: true, force: true });
  }
});

test('apply blocks a split view recorded without sources and allows it with sources', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-preflight-'));
  const previous = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const record = {
    denomination: {
      id: 'DENOM_001',
      name: 'Apostolic Church',
      family: 'Restorationist',
      founded_year: '33',
      region_origin: 'Jerusalem',
      description: 'A short description.',
      est_members_global: null,
      is_active: false,
    },
    families: ['Restorationist'],
    answers: [{ question_id: 'Q1', answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1'] }],
    questions: [{ id: 'Q1', options: [{ id: 'O1' }, { id: 'O2' }], modes: { quick: true } }],
  };
  const rig = integrationRig(record);
  try {
    const exec = { agent: { session: { header: { cwd: dir } } } };
      // Round 1: an answered row with no citation is refused at save time with
    // nothing persisted.
    await rig.tools.get('tc_authoring_begin').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' }, exec);
    let items = denominationChecklist(record, { 'answer:Q1:option_ids': ['O1', 'O2'] });
    items = items.map((item) => (item.target.startsWith('answer:Q1:') ? { ...item, sources: [] } : item));
    await assert.rejects(
      rig.tools.get('tc_authoring_checklist_save').execute({ taskKey: 'denomination-data:quick:DENOM_001', items }, exec),
      /authoring_answer_uncited/,
    );

    // Round 2: evidence on a certainty/tolerance item is not answer evidence;
    // the save is refused for the citation on the judgment item.
    items = denominationChecklist(record, { 'answer:Q1:option_ids': ['O1', 'O2'] }).map((item) =>
      item.target.startsWith('answer:Q1:') ? { ...item, sources: [] } : item,
    );
    items = items.map((item) =>
      item.target === 'answer:Q1:certainty'
        ? { ...item, sources: [{ title: 'Denominational statement', url: 'https://example.org/statement' }] }
        : item,
    );
    await assert.rejects(
      rig.tools.get('tc_authoring_checklist_save').execute({ taskKey: 'denomination-data:quick:DENOM_001', items }, exec),
      (error) => {
        assert.match(error.message, /authoring_answer_label_cited/);
        assert.match(error.message, /authoring_answer_uncited/);
        return true;
      },
    );

    // Round 3: a citable source on the answer's option_ids item passes save and apply.
    items = denominationChecklist(record, { 'answer:Q1:option_ids': ['O1', 'O2'] });
    await rig.tools.get('tc_authoring_checklist_save').execute({ taskKey: 'denomination-data:quick:DENOM_001', items }, exec);
    await rig.tools.get('tc_authoring_checklist_decide').execute(
      { taskKey: 'denomination-data:quick:DENOM_001', decisions: { 'answer.Q1.option_ids': 'implement' } },
      exec,
    );
    const applied = await rig.tools.get('tc_authoring_apply').execute({ taskKey: 'denomination-data:quick:DENOM_001' }, exec);
    assert.equal(applied.ok, true);
    const patch = rig.calls.find((c) => c.method === 'PATCH');
    assert.deepEqual(patch.body.answers[0].option_ids, ['O1', 'O2']);
    const answerRows = rig.calls
      .filter((c) => c.method === 'POST' && /source-refs/.test(c.url))
      .flatMap((c) => c.body?.refs ?? [])
      .filter((row) => row.table_name === 'denomination_answers');
    assert.ok(answerRows.length > 0);
    // Only the answer bucket is ever written for an answer: never certainty or tolerance.
    assert.deepEqual([...new Set(answerRows.map((row) => row.field_name))], ['answer']);
  } finally {
    rig.restore();
    if (previous === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previous;
    await rm(dir, { recursive: true, force: true });
  }
});
