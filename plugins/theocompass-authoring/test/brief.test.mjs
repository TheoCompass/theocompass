import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as plugin from '../index.js';
import { AXIS_KEYS, CERTAINTY_LABELS, TOLERANCE_LABELS } from '../../../shared/rules/labels.js';
import { BRIEF_DIGEST_VERSION, ITEM_SCHEMA_TEXT, buildBrief, briefRecord, digestFor } from '../lib/brief.js';
import { readBriefCache } from '../lib/store.js';

const RECORD = {
  id: 'GOD_01',
  full_text: 'What is your view of God?',
  options: [
    { id: 'A1', answer_text: 'God is one being', theological_label: 'Unitarian', description: 'God is a single being.' },
    { id: 'A2', answer_text: 'God is three persons', theological_label: 'Evangelical', description: 'God exists as three distinct persons.' },
  ],
};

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

test('buildBrief: question-content brief carries record, targets, item contract and digest', () => {
  const brief = buildBrief({ phase: 'question-content', id: 'GOD_01', record: RECORD });
  assert.equal(brief.taskKey, 'question-content:GOD_01');
  assert.equal(brief.scope, 'all');
  assert.equal(brief.rules.digestVersion, BRIEF_DIGEST_VERSION);
  assert.equal(brief.record.full_text, RECORD.full_text);
  assert.deepEqual(brief.record.options.map((o) => o.id), ['A1', 'A2']);
  assert.ok(brief.targets.includes('question:text'));
  for (const option of RECORD.options) {
    for (const field of ['answer_text', 'description', 'theological_label']) {
      assert.ok(brief.targets.includes(`option:${option.id}:${field}`), `missing target for ${option.id}.${field}`);
    }
  }
  assert.equal(brief.targets.length, 7);
  assert.ok(brief.digest.some((line) => line.includes('<= 15 words')));
  assert.ok(brief.digest.some((line) => /technical theological words are rejected/.test(line)));
  assert.ok(brief.digest.some((line) => /Banned technical words/.test(line)));
  assert.match(ITEM_SCHEMA_TEXT, /targets/);
  assert.match(ITEM_SCHEMA_TEXT, /proposals/);
  assert.match(ITEM_SCHEMA_TEXT, /<=50 words/);
});

test('buildBrief: question-hidden brief exposes all 12 axes, poles and N/A normalisation', () => {
  const scoring = Object.fromEntries(AXIS_KEYS.map((axis, i) => [axis, i < 2 ? (i === 0 ? 20 : 0) : undefined]));
  const record = {
    ...RECORD,
    hidden_dimensions: { [AXIS_KEYS[0]]: 30 },
    options: RECORD.options.map((o, i) => ({ ...o, scoring: { ...scoring, [AXIS_KEYS[0]]: i === 0 ? 20 : 80 } })),
  };
  const brief = buildBrief({ phase: 'question-hidden', id: 'GOD_01', record });
  assert.equal(brief.record.axes.length, 12);
  assert.deepEqual(brief.record.axes.map((a) => a.key), AXIS_KEYS);
  assert.equal(brief.record.hidden_dimensions[AXIS_KEYS[0]], 30);
  assert.equal(brief.record.hidden_dimensions[AXIS_KEYS[1]], 'N/A');
  assert.equal(brief.record.options[0].scoring[AXIS_KEYS[1]], 0);
  assert.equal(brief.record.options[0].scoring[AXIS_KEYS[3]], 'N/A');
  assert.equal(brief.targets.length, 12);
  assert.ok(brief.targets.every((t) => t.startsWith('axis:')));
  // Poles: 100 is the left/first pole, 0 the right/last pole.
  assert.equal(brief.record.axes[0].score100, 'Progressive');
  assert.equal(brief.record.axes[0].score0, 'Orthodox');
  const digest = digestFor('question-hidden').join('\n');
  assert.match(digest, /100 = LEFT pole/);
  assert.match(digest, /All options tied on an axis -> drop it/);
  assert.match(digest, /every cell and the hidden weight are "N\/A" \(never 0\)/);
  assert.match(digest, /no separate penalty, formula or discount/);
  assert.match(digest, /including below 50/);
  assert.match(digest, /secondary but real axis at a lower positive weight/);
});

test('buildBrief: denomination brief respects scope (metadata vs all) and labels', () => {
  const data = {
    denomination: {
      name: 'Apostolic Church',
      family: 'Restorationist',
      founded_year: 33,
      region_origin: 'Jerusalem',
      description: 'Old description',
      est_members_global: null,
      is_active: false,
    },
    families: ['Restorationist', 'Catholic'],
    questions: [
      { id: 'GOD_01', full_text: 'Q1', modes: { quick: true, standard: true, deep: true }, options: [{ id: 'A1', answer_text: 'God is one being', theological_label: 'Unitarian' }, { id: 'A2', answer_text: 'God is three persons', theological_label: 'Trinitarian' }] },
      { id: 'BIB_01', full_text: 'Q2', modes: { quick: false, standard: true, deep: true }, options: [{ id: 'B1', answer_text: 'Bible is reliable' }, { id: 'B2', answer_text: 'Bible is fallible' }] },
    ],
    answers: [{ question_id: 'GOD_01', answer_text: 'God is one being', certainty: 'Certain', tolerance: 'Discerning', option_ids: ['A1'] }],
  };
  const all = buildBrief({ phase: 'denomination-data', id: 'DENOM_001', scope: 'all', record: data });
  assert.equal(all.taskKey, 'denomination-data:all:DENOM_001');
  assert.equal(all.record.answers.length, 2);
  assert.deepEqual(all.record.answers[1], { question_id: 'BIB_01', answer_text: '', certainty: '', tolerance: '', option_ids: [] });
  assert.equal(all.targets.length, 7 + 4 + 4);
  assert.ok(all.targets.includes('denomination:founded_year'));
  assert.ok(all.targets.includes('answer:GOD_01:certainty'));
  assert.deepEqual(all.record.certainty_labels, CERTAINTY_LABELS);
  assert.deepEqual(all.record.tolerance_labels, TOLERANCE_LABELS);
  assert.deepEqual(all.record.families, ['Restorationist', 'Catholic']);

  const meta = buildBrief({ phase: 'denomination-data', id: 'DENOM_001', scope: 'metadata', record: data });
  assert.equal(meta.taskKey, 'denomination-data:metadata:DENOM_001');
  assert.equal(meta.record.questions.length, 0);
  assert.equal(meta.record.answers.length, 0);
  assert.deepEqual(meta.targets, ['denomination:name', 'denomination:family', 'denomination:founded_year', 'denomination:region_origin', 'denomination:description', 'denomination:est_members_global', 'denomination:is_active']);
  assert.equal(meta.record.denomination.is_active, false);

  const digest = digestFor('denomination-data').join('\n');
  assert.match(digest, /founded_year canonical forms only/);
  assert.match(digest, /Not Sure \+ Discerning|Not Sure \+ Discerning/);
  assert.match(digest, /Certain \+ Opposed/);
  assert.match(digest, /split view \(answer drawn from more than one option.*every selected option id.*evidence sources/);
  assert.match(digest, /CERTAINTY AND EVIDENCE STRENGTH ARE INDEPENDENT/);
  assert.match(digest, /inferred-only evidence at high certainty as a warning, never an automatic rejection/);
  assert.match(digest, /Silence and inference are different things/);
  assert.match(digest, /specific 10-25 word full-sentence explanation of WHY/);
  assert.match(digest, /Inference does not set certainty or importance by rule/);
  assert.match(digest, /Extremely Accepting \(non-essential\) to Salvation issue \(core dogma\)/);
  assert.match(digest, /strength primary \| strong_secondary \| secondary \| contested/);
  // is_active accepts 1/'1' and normalises to boolean.
  assert.equal(briefRecord('denomination-data', { ...data, denomination: { ...data.denomination, is_active: 1 } }, 'metadata').denomination.is_active, true);
  assert.equal(briefRecord('denomination-data', { ...data, denomination: { ...data.denomination, is_active: '1' } }, 'metadata').denomination.is_active, true);
});

test('tc_authoring_context: one call creates the review, fetches the record once and caches it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-context-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const calls = [];
  let record = { ...RECORD };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET' });
    return jsonResponse({ ok: true, record });
  };
  try {
    const first = await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    assert.equal(first.ok, true);
    assert.equal(first.created, true);
    assert.equal(first.cached, false);
    assert.equal(first.taskKey, 'question-content:GOD_01');
    assert.equal(first.record.full_text, RECORD.full_text);
    assert.ok(first.targets.includes('question:text'));
    assert.equal(first.schema, ITEM_SCHEMA_TEXT);
    assert.equal(first.digestVersion, undefined);
    assert.match(first.summary, /Targets \(7\)/);
    assert.match(first.summary, /Limits: answer text <= 15 words/);
    assert.equal(first.rules.digestVersion, BRIEF_DIGEST_VERSION);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://api.test/api/admin/questions/GOD_01');
    assert.equal(calls[0].method, 'GET');

    // Second call is served from the cached brief: no second request, no reset.
    record = { ...RECORD, full_text: 'Changed on the server' };
    const second = await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    assert.equal(second.created, false);
    assert.equal(second.cached, true);
    assert.equal(second.record.full_text, RECORD.full_text);
    assert.equal(calls.length, 1);
    assert.equal(typeof (await readBriefCache(dir, 'question-content:GOD_01')).cachedAt, 'string');

    // refresh forces a re-read of the admin record.
    const third = await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'GOD_01', refresh: true }, exec);
    assert.equal(third.cached, false);
    assert.equal(third.record.full_text, 'Changed on the server');
    assert.equal(calls.length, 2);

    // Existing review items survive a context call.
    const reviewFile = join(dir, '.theocompass', 'authoring', 'question-content_GOD_01.json');
    assert.equal(JSON.parse(await (await import('node:fs/promises')).readFile(reviewFile, 'utf8')).items.length, 0);

    // Stale cached brief (old digest version) is rebuilt from the admin API.
    const cachePath = join(dir, '.theocompass', 'authoring', 'briefs', 'question-content_GOD_01.json');
    const cached = JSON.parse(await (await import('node:fs/promises')).readFile(cachePath, 'utf8'));
    await writeFile(cachePath, JSON.stringify({ ...cached, digestVersion: 'old' }), 'utf8');
    const fourth = await tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'GOD_01' }, exec);
    assert.equal(fourth.cached, false);
    assert.equal(calls.length, 3);

    // Argument validation mirrors tc_authoring_begin.
    await assert.rejects(() => tools.get('tc_authoring_context').execute({ phase: 'bogus', id: 'GOD_01' }, exec), /Unknown phase/);
    await assert.rejects(() => tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'GOD_01', scope: 'quick' }, exec), /scope only applies to denomination-data/);
    await assert.rejects(() => tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'has space' }, exec), /id must be/);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_context: denomination-data requires an explicit mode and quick scope asks only quick targets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-context-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_ADMIN_CODE = 'test-code';
  const tools = fakeContext();
  const exec = makeExec(dir);
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return jsonResponse({
      ok: true,
      data: {
        denomination: { name: 'Apostolic Church', family: 'Restorationist', founded_year: 33, region_origin: 'Jerusalem', description: 'Old description', est_members_global: null, is_active: false },
        families: ['Restorationist'],
        questions: [{ id: 'GOD_01', modes: { quick: true }, options: [{ id: 'A1', answer_text: 'God is one being', theological_label: 'Unitarian' }, { id: 'A2', answer_text: 'God is three persons', theological_label: 'Trinitarian' }] }],
        answers: [],
      },
    });
  };
  try {
    // No implicit default and no legacy "all" scope for a new review; metadata is its own review.
    await assert.rejects(
      () => tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_001' }, exec),
      /needs an explicit scope/,
    );
    await assert.rejects(
      () => tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'all' }, exec),
      /not allowed for a new review/,
    );
    const meta = await tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'metadata' }, exec);
    assert.equal(meta.taskKey, 'denomination-data:metadata:DENOM_001');
    assert.equal(meta.targets.length, 7);
    assert.ok(meta.targets.every((t) => t.startsWith('denomination:')));
    assert.equal(meta.record.questions.length, 0);
    const brief = await tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'quick' }, exec);
    assert.equal(brief.taskKey, 'denomination-data:quick:DENOM_001');
    assert.equal(brief.created, true);
    // A quick-scope review covers the answers and stances of the quick-mode
    // questions only (4 fields per question); the profile is its own review.
    assert.equal(brief.targets.length, 4);
    assert.deepEqual(brief.targets, [
      'answer:GOD_01:answer_text',
      'answer:GOD_01:certainty',
      'answer:GOD_01:tolerance',
      'answer:GOD_01:option_ids',
    ]);
    assert.equal(brief.record.questions.length, 1);
    assert.equal(brief.scope, 'quick');
    // One fetch for the metadata slice above, one for quick (each slice caches its own brief).
    assert.equal(calls.length, 2);
    assert.equal(calls[0], 'http://api.test/api/admin/denominations/DENOM_001');
    assert.ok(await readBriefCache(dir, 'denomination-data:quick:DENOM_001'));

    await assert.rejects(() => tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id: 'DENOM_001', scope: 'weekly' }, exec), /unknown denomination scope/);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    await rm(dir, { recursive: true, force: true });
  }
});

test('tc_authoring_context: missing admin code on a remote API is a clear error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-context-'));
  const previousEnv = process.env.THEOCOMPASS_ADMIN_CODE;
  const previousBase = process.env.THEOCOMPASS_API_BASE;
  delete process.env.THEOCOMPASS_ADMIN_CODE;
  process.env.THEOCOMPASS_API_BASE = 'https://api.example.test';
  const tools = fakeContext({});
  const exec = makeExec(dir);
  try {
    await assert.rejects(() => tools.get('tc_authoring_context').execute({ phase: 'question-content', id: 'GOD_01' }, exec), /THEOCOMPASS_ADMIN_CODE/);
    assert.equal(await readBriefCache(dir, 'question-content:GOD_01'), null);
  } finally {
    if (previousEnv === undefined) delete process.env.THEOCOMPASS_ADMIN_CODE;
    else process.env.THEOCOMPASS_ADMIN_CODE = previousEnv;
    if (previousBase === undefined) delete process.env.THEOCOMPASS_API_BASE;
    else process.env.THEOCOMPASS_API_BASE = previousBase;
    await rm(dir, { recursive: true, force: true });
  }
});
