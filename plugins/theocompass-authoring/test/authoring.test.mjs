import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  AUTHORING_LIMITS,
  checkAuthoringItems,
  checkDenominationItemFindings,
  checkDenominationItems,
  checkDenominationState,
  checkHiddenItems,
  checkHiddenState,
  checkQuestionContentState,
  countWords,
  foundedYearError,
  technicalTermHits,
} from '../../../shared/rules/authoring.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';
import { isCitableSource, validateSourceRef } from '../../../shared/rules/provenance.js';

const rules = (findings, rule) => findings.filter((f) => f.rule === rule);
const option = (id, over = {}) => ({
  id,
  answer_text: 'A short answer',
  description: 'A short description of the position.',
  theological_label: 'Label',
  ...over,
});

test('question content: answer/description/word caps, preferred ranges and labels', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
  assert.equal(countWords('  one two   three '), 3);
  const state = {
    full_text: 'Which statement fits best?',
    options: [
      option('A1', { answer_text: words(16), description: words(36), theological_label: words(5) }),
      option('A2', { answer_text: words(11), description: words(31) }),
      option('A3', { answer_text: words(10), description: words(30) }),
    ],
  };
  const out = checkQuestionContentState(state);
  assert.equal(rules(out, 'authoring_answer_text_length').filter((f) => f.severity === 'error').length, 1);
  assert.equal(rules(out, 'authoring_answer_text_length').filter((f) => f.severity === 'warn').length, 1);
  assert.equal(rules(out, 'authoring_description_length').filter((f) => f.severity === 'error').length, 1);
  assert.equal(rules(out, 'authoring_description_length').filter((f) => f.severity === 'warn').length, 1);
  assert.equal(rules(out, 'authoring_label_length').length, 1);
  const err = rules(out, 'authoring_answer_text_length').find((f) => f.severity === 'error');
  assert.equal(err.target, 'option:A1:answer_text');
  assert.equal(AUTHORING_LIMITS.answerTextMaxWords, 15);
  // Exactly at the preferred boundary is fine.
  const ok = checkQuestionContentState({ full_text: 'Q?', options: [option('B1'), option('B2')] });
  assert.deepEqual(ok, []);
});

test('question content: fewer than two options is an error only for a complete state', () => {
  const one = { full_text: 'Q?', options: [option('A1')] };
  assert.equal(rules(checkQuestionContentState(one), 'authoring_option_count').length, 1);
  assert.equal(rules(checkQuestionContentState(one, { complete: false }), 'authoring_option_count').length, 0);
});

test('technical words are errors in question wording, answers and descriptions but not in labels', () => {
  const hits = technicalTermHits('Does the sacrament of the Eucharist convey grace? It is Trinitarian and about the filioque');
  assert.deepEqual(hits, ['sacrament', 'trinitarian', 'filioque']);
  assert.deepEqual(technicalTermHits('Believers are baptized with water and receive the Holy Spirit, as the Bible teaches.'), []);
  const state = {
    full_text: 'Is the Eucharist a means of grace?',
    options: [
      option('A1', { answer_text: 'Yes, by transubstantiation', theological_label: 'Transubstantiation' }),
      option('A2', { description: 'The doctrine of sola scriptura applies.', theological_label: 'Sola Scriptura' }),
    ],
  };
  const out = checkQuestionContentState(state);
  const tech = rules(out, 'authoring_technical_word');
  assert.deepEqual(tech.map((f) => f.target).sort(), ['option:A1:answer_text', 'option:A2:description']);
  assert.equal(tech.every((f) => f.severity === 'error'), true);
  assert.equal(tech.some((f) => f.target.includes('theological_label')), false);
});

function hiddenState({ hidden, a, b, axes = ['Theol_Cons_Lib'] }) {
  return {
    hidden_dimensions: Object.fromEntries(axes.map((axis, i) => [axis, hidden[i] ?? 'N/A'])),
    options: [
      { id: 'A1', scoring: Object.fromEntries(axes.map((axis, i) => [axis, a[i] ?? 'N/A'])) },
      { id: 'A2', scoring: Object.fromEntries(axes.map((axis, i) => [axis, b[i] ?? 'N/A'])) },
    ],
  };
}

test('hidden: zero is invalid, all-tied numeric axes must be dropped, N/A must agree on both sides', () => {
  // zero hidden weight
  let out = checkHiddenState(hiddenState({ hidden: [0], a: [20], b: [80] }));
  assert.equal(rules(out, 'authoring_hidden_zero').length, 1);
  // all tied numeric
  out = checkHiddenState(hiddenState({ hidden: [55], a: [40], b: [40] }));
  assert.equal(rules(out, 'authoring_axis_all_tied').length, 1);
  assert.equal(rules(out, 'authoring_axis_all_tied')[0].target, 'axis:Theol_Cons_Lib');
  // numeric as string is coerced; distinct levels pass
  out = checkHiddenState(hiddenState({ hidden: ['55'], a: ['20'], b: ['80'] }));
  assert.deepEqual(out, []);
  // dropped axis: both sides N/A
  out = checkHiddenState(hiddenState({ hidden: ['N/A'], a: ['N/A'], b: ['N/A'] }));
  assert.deepEqual(out, []);
  // hidden N/A but option scored
  out = checkHiddenState(hiddenState({ hidden: ['N/A'], a: [0], b: ['N/A'] }));
  assert.equal(rules(out, 'authoring_axis_n_a_mismatch').length, 1);
  // hidden numeric but one option N/A
  out = checkHiddenState(hiddenState({ hidden: [55], a: ['N/A'], b: [80] }));
  assert.equal(rules(out, 'authoring_axis_n_a_mismatch').length, 1);
  // all numeric but equal to 0 is still an all-tied axis (drop it), never a 0 weight
  out = checkHiddenState(hiddenState({ hidden: [40], a: [0], b: [0] }));
  assert.equal(rules(out, 'authoring_axis_all_tied').length, 1);
  assert.equal(rules(out, 'authoring_hidden_zero').length, 0);
  // a positive weight below 50 counts; only a true zero is invalid
  out = checkHiddenState(hiddenState({ hidden: [1], a: [10], b: [90] }));
  assert.deepEqual(out, []);
  // option value out of range
  out = checkHiddenState(hiddenState({ hidden: [55], a: [120], b: [80] }));
  assert.equal(rules(out, 'authoring_option_score_value').length, 1);
});

test('hidden: every axis item must list every option once', () => {
  const items = [
    {
      target: `axis:${AXIS_KEYS[0]}`,
      value: { hidden: 50, scoring: [{ option_id: 'A1', score: 20 }] },
    },
    {
      target: `axis:${AXIS_KEYS[1]}`,
      value: { hidden: 30, scoring: [{ option_id: 'A1', score: 20 }, { option_id: 'A2', score: 70 }] },
    },
  ];
  const out = checkHiddenItems(items);
  assert.ok(rules(out, 'authoring_hidden_option_coverage').some((f) => f.target === `axis:${AXIS_KEYS[0]}`));
  // value shape
  const bad = checkHiddenItems([{ target: `axis:${AXIS_KEYS[0]}`, value: 50 }]);
  assert.equal(rules(bad, 'authoring_hidden_value_shape').length, 1);
  // unknown axis
  const unknown = checkHiddenItems([{ target: 'axis:Nope', value: { hidden: 5, scoring: [] } }]);
  assert.equal(rules(unknown, 'authoring_axis_target').length, 1);
});

test('denomination: founded_year canonical forms and region word limit', () => {
  for (const ok of ['', '33', 'c. 1534', '1534–1540', '1054; 1204', 'c. 1609–c. 1620', '1830–1844; 1863']) {
    assert.equal(foundedYearError(ok), null, ok);
  }
  for (const bad of ['around 1534', '1534-1540', '16th century', '1534, 1540']) {
    assert.ok(foundedYearError(bad), bad);
  }
  const base = {
    denomination: { name: 'X', family: 'Restorationist', founded_year: 'c. 1534', region_origin: 'German lands', description: 'A short description.', est_members_global: null, is_active: false },
    answers: [],
    families: ['Restorationist'],
  };
  assert.deepEqual(checkDenominationState(base), []);
  const region = checkDenominationState({ ...base, denomination: { ...base.denomination, region_origin: 'one two three four five' } });
  assert.equal(rules(region, 'authoring_region_words').length, 1);
  const family = checkDenominationState({ ...base, denomination: { ...base.denomination, family: 'Nope' }, families: ['Restorationist'] });
  assert.equal(rules(family, 'denomination_family_known').length, 1);
  const inactiveMembers = checkDenominationState({ ...base, denomination: { ...base.denomination, est_members_global: 1000 } });
  assert.equal(rules(inactiveMembers, 'authoring_members_inactive').length, 1);
});

test('denomination: answer completeness, certainty/tolerance labels and silence pairs', () => {
  const base = {
    denomination: { name: 'X', family: 'Restorationist', description: 'A short description.', is_active: false },
    questions: [{ id: 'Q1', options: [{ id: 'O1' }, { id: 'O2' }] }],
  };
  const row = (over) => ({
    question_id: 'Q1', answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1'], ...over,
  });
  assert.deepEqual(checkDenominationState({ ...base, answers: [row()] }), []);
  // answered but missing a label
  let out = checkDenominationState({ ...base, answers: [row({ certainty: '' })] });
  assert.ok(rules(out, 'authoring_answer_incomplete').some((f) => f.target === 'answer:Q1:certainty'));
  out = checkDenominationState({ ...base, answers: [row({ tolerance: 'Bogus' })] });
  assert.equal(rules(out, 'tolerance_allowed').length, 1);
  // unknown option
  out = checkDenominationState({ ...base, answers: [row({ option_ids: ['O9'] })] });
  assert.equal(rules(out, 'authoring_answer_option_unknown').length, 1);
  // valid silence rows pass
  let silence = checkDenominationState({ ...base, answers: [row({ answer_text: '', option_ids: [], certainty: 'Not Sure', tolerance: 'Discerning' })] });
  assert.deepEqual(silence, []);
  silence = checkDenominationState({ ...base, answers: [row({ answer_text: '', option_ids: [], certainty: 'Certain', tolerance: 'Opposed' })] });
  assert.deepEqual(silence, []);
  // untouched blank rows are fine
  silence = checkDenominationState({ ...base, answers: [row({ answer_text: '', option_ids: [], certainty: '', tolerance: '' })] });
  assert.deepEqual(silence, []);
  // invalid silence combos
  for (const [certainty, tolerance] of [['Not Sure', 'Charitable'], ['Certain', 'Discerning'], ['Leaning', 'Discerning']]) {
    const bad = checkDenominationState({ ...base, answers: [row({ answer_text: '', option_ids: [], certainty, tolerance })] });
    assert.equal(rules(bad, 'authoring_silence_pair').length, 1, `${certainty}/${tolerance}`);
  }
  // blank answer with only one label filled is not a silence
  const half = checkDenominationState({ ...base, answers: [row({ answer_text: '', option_ids: [], certainty: '', tolerance: 'Discerning' })] });
  assert.equal(rules(half, 'authoring_silence_pair').length, 1);
  // active row needs a description
  const active = checkDenominationState({ ...base, denomination: { ...base.denomination, is_active: true, description: '' }, answers: [] });
  assert.equal(rules(active, 'active_description_empty').length, 1);
});

test('save-time item checks are per-field: a partial checklist is not judged as incomplete', () => {
  // A single option item in a question-content checklist does not trigger the option count.
  const content = checkAuthoringItems('question-content', [
    { target: 'option:Q1_A02:answer_text', value: 'Transubstantiation is the change' },
  ]);
  assert.deepEqual(content.map((f) => f.rule), ['authoring_technical_word']);
  // A single certainty item is allowed on its own; only the label is validated.
  const okCert = checkAuthoringItems('denomination-data', [{ target: 'answer:GOD_01:certainty', value: 'Leaning' }]);
  assert.deepEqual(okCert, []);
  const badCert = checkAuthoringItems('denomination-data', [{ target: 'answer:GOD_01:certainty', value: 'Pretty sure' }]);
  assert.deepEqual(badCert.map((f) => f.rule), ['certainty_allowed']);
  // Description word cap and technical word apply at save time.
  const long = checkDenominationItemFindings([
    { target: 'denomination:description', value: Array.from({ length: 36 }, () => 'w').join(' ') },
  ]);
  assert.equal(long[0].rule, 'authoring_description_length');
  // Per-field checks do not judge the whole answer or the family.
  const silent = checkDenominationItemFindings([
    { target: 'answer:GOD_01:answer_text', value: '' },
    { target: 'answer:GOD_01:certainty', value: 'Not Sure' },
    { target: 'answer:GOD_01:tolerance', value: 'Charitable' },
  ]);
  assert.deepEqual(silent, []);
});

test('denomination citations: every answered row cites its answer, judgment fields are never cited', () => {
  const URL_SRC = { title: 'Denominational statement', url: 'https://example.org/statement' };
  const INFERRED = { title: 'Inferred from early records', inferred: true };
  const TITLE_ONLY = { title: 'Rule §3.3' };
  const row = (extra = {}, answer = { answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1'] }) => {
    const sourcesFor = { answer_text: [], certainty: [], tolerance: [], option_ids: [], ...extra };
    return Object.entries(answer).map(([field, value]) => ({
      target: `answer:Q1:${field}`,
      value,
      sources: sourcesFor[field],
    }));
  };

  // Family membership is out of scope for a checklist (no families list here);
  // keep the answer-target findings.
  const citeRules = (items) =>
    checkDenominationItems(items).filter(
      (f) =>
        f.target.startsWith('answer:') &&
        ['authoring_answer_uncited', 'authoring_silence_uncited', 'authoring_answer_label_cited', 'authoring_split_evidence'].includes(f.rule),
    );

  // No citation at all on an answered row -> uncited, reported on the answer_text item.
  let findings = citeRules(row());
  assert.deepEqual(findings.map((f) => f.rule), ['authoring_answer_uncited']);
  assert.equal(findings[0].target, 'answer:Q1:answer_text');

  // A bare rule-document title is a working note, not a stored citation.
  findings = citeRules(row({ answer_text: [TITLE_ONLY] }));
  assert.deepEqual(findings.map((f) => f.rule), ['authoring_answer_uncited']);
  assert.deepEqual(
    citeRules(row({ answer_text: [{ title: 'A doc with no link' }] })).map((f) => f.rule),
    ['authoring_answer_uncited'],
  );

  // Certainty and tolerance carry no citations of their own; doing so is an error,
  // and their sources do not count as answer evidence.
  findings = citeRules(row({ certainty: [URL_SRC], tolerance: [INFERRED] }));
  assert.deepEqual(findings.map((f) => f.rule).sort(), [
    'authoring_answer_label_cited',
    'authoring_answer_label_cited',
    'authoring_answer_uncited',
  ]);
  assert.deepEqual(
    findings.filter((f) => f.rule === 'authoring_answer_label_cited').map((f) => f.target).sort(),
    ['answer:Q1:certainty', 'answer:Q1:tolerance'],
  );

  // A stored citation on the answer's own items (URL, or an inferred basis) clears the rule.
  assert.deepEqual(citeRules(row({ answer_text: [URL_SRC] })), []);
  assert.deepEqual(citeRules(row({ option_ids: [INFERRED] })), []);
  assert.deepEqual(citeRules(row({ answer_text: [URL_SRC], certainty: [], tolerance: [] })), []);

  // A silence row must be explained with a citable source on its answer items.
  const silent = { answer_text: '', certainty: 'Not Sure', tolerance: 'Discerning', option_ids: [] };
  findings = citeRules(row({}, silent));
  assert.deepEqual(findings.map((f) => f.rule), ['authoring_silence_uncited']);
  assert.equal(findings[0].target, 'answer:Q1:answer_text');
  assert.match(findings[0].message, /apathetic silence \(Not Sure \+ Discerning\)/);
  assert.deepEqual(citeRules(row({ answer_text: [URL_SRC] }, silent)), []);
  assert.deepEqual(citeRules(row({ option_ids: [INFERRED] }, silent)), []);
  // A bare rule-document title does not explain a silence either.
  assert.deepEqual(citeRules(row({ answer_text: [TITLE_ONLY] }, silent)).map((f) => f.rule), ['authoring_silence_uncited']);
  // Certainty/tolerance sources are rejected and do not count as the silence's explanation.
  findings = citeRules(row({ certainty: [URL_SRC] }, { ...silent, certainty: 'Certain', tolerance: 'Opposed' }));
  assert.deepEqual(findings.map((f) => f.rule).sort(), ['authoring_answer_label_cited', 'authoring_silence_uncited']);
  // An unfinished row (no answer, no labels) is not a silence and needs no source.
  assert.deepEqual(
    citeRules(row({}, { answer_text: '', certainty: '', tolerance: '', option_ids: [] })),
    [],
  );

  // Split views need citable evidence on the answer's items; a source on the
  // certainty item is not answer evidence.
  const split = { answer_text: 'One view', certainty: 'Certain', tolerance: 'Charitable', option_ids: ['O1', 'O2'] };
  findings = citeRules(row({ certainty: [URL_SRC] }, split));
  assert.ok(findings.some((f) => f.rule === 'authoring_split_evidence'));
  assert.ok(!findings.some((f) => f.rule === 'authoring_split_evidence' && f.severity !== 'error'));
  assert.deepEqual(
    citeRules(row({ option_ids: [URL_SRC] }, split)).map((f) => f.rule),
    [],
  );

  // Save-time item checks flag the same rules, including an uncited silence.
  const answeredNoCitation = checkDenominationItemFindings([{ target: 'answer:Q1:answer_text', value: 'One view', sources: [] }]);
  assert.deepEqual(answeredNoCitation.map((f) => f.rule), ['authoring_answer_uncited']);
  const labelCited = checkDenominationItemFindings([{ target: 'answer:Q1:certainty', value: 'Certain', sources: [URL_SRC] }]);
  assert.deepEqual(labelCited.map((f) => f.rule), ['authoring_answer_label_cited']);
  const silentItems = (extra = {}) => row(extra, silent);
  assert.deepEqual(
    checkDenominationItemFindings(silentItems()).map((f) => f.rule),
    ['authoring_silence_uncited'],
  );
  assert.deepEqual(checkDenominationItemFindings(silentItems({ answer_text: [URL_SRC] })), []);

  // Provenance: denomination_answers accepts only the `answer` field; certainty
  // and tolerance are rejected as source fields.
  const base = { table_name: 'denomination_answers', row_id: 'DENOM_001|GOD_01', citation_text: 'A source', url: 'https://example.org/statement' };
  assert.deepEqual(validateSourceRef({ ...base, field_name: 'answer' }).errors, []);
  assert.deepEqual(validateSourceRef({ ...base, field_name: null }).errors, []);
  for (const field_name of ['certainty', 'tolerance']) {
    const error = validateSourceRef({ ...base, field_name }).errors.find((e) => e.rule === 'source_ref_field');
    assert.ok(error, `${field_name} must be rejected as a source field`);
    assert.match(error.message, /is not one of answer for denomination_answers/);
  }
  assert.equal(isCitableSource({ title: 'Statement', url: 'https://example.org/s' }), true);
  assert.equal(isCitableSource({ title: 'Inferred basis', inferred: true }), true);
  assert.equal(isCitableSource({ title: 'Rule §3.3' }), false);
  assert.equal(isCitableSource('Rule §3.3'), false);
  assert.equal(isCitableSource({ title: 'Inferred with link', inferred: true, url: 'https://example.org/x' }), false);
  assert.equal(isCitableSource({ title: 'Not web', url: 'ftp://example.org/x' }), false);
});

test('certainty is not capped by source strength for answered or hostile-silence rows', () => {
  const PRIMARY = { title: 'Denominational constitution', url: 'https://example.org/c', strength: 'primary' };
  const STRONG = { title: 'Settled scholarship', url: 'https://example.org/s', strength: 'strong_secondary' };
  const SECONDARY = { title: 'Credible survey', url: 'https://example.org/v', strength: 'secondary' };
  const CONTESTED = { title: 'Debated account', url: 'https://example.org/d', strength: 'contested' };
  const INFERRED = { title: 'Inferred from early records', inferred: true };
  const row = (labels, sources = [], text = '') =>
    [
      { target: 'answer:Q1:answer_text', value: text, sources },
      { target: 'answer:Q1:option_ids', value: [], sources: [] },
      { target: 'answer:Q1:certainty', value: labels[0], sources: [] },
      { target: 'answer:Q1:tolerance', value: labels[1], sources: [] },
    ];
  const errors = (items) => checkDenominationItemFindings(items).filter((f) => f.severity === 'error');
  const hostile = ['Certain', 'Opposed'];
  const apathetic = ['Not Sure', 'Discerning'];

  // A hostile silence (Certain + Opposed) may rest on any citable source class.
  for (const source of [PRIMARY, STRONG, SECONDARY, CONTESTED, INFERRED]) {
    assert.deepEqual(errors(row(hostile, [source])), [], JSON.stringify(source));
  }
  // A hostile silence with no citation is still rejected by the citation rule.
  assert.deepEqual(errors(row(hostile, [])).map((f) => f.rule), ['authoring_silence_uncited']);
  // Answered rows may state Certain on any citable source class.
  for (const source of [PRIMARY, STRONG, SECONDARY, CONTESTED, INFERRED]) {
    assert.deepEqual(errors(row(['Certain', 'Discerning'], [source], 'Yes')), [], JSON.stringify(source));
  }
  // Apathetic silence and unfinished rows remain unjudged by any certainty rule.
  for (const weak of [SECONDARY, CONTESTED, INFERRED, PRIMARY]) {
    assert.deepEqual(errors(row(apathetic, [weak])), [], JSON.stringify(weak));
  }
  assert.deepEqual(errors(row(['', ''], [SECONDARY])), []);
});

test('Certain with inferred-only evidence is a non-blocking warning', () => {
  const row = (certainty, source) => [
    { target: 'answer:Q1:answer_text', value: 'Yes', sources: [source] },
    { target: 'answer:Q1:option_ids', value: [], sources: [] },
    { target: 'answer:Q1:certainty', value: certainty, sources: [] },
    { target: 'answer:Q1:tolerance', value: 'Discerning', sources: [] },
  ];
  const inferred = { title: 'Inferred from early records', inferred: true };
  const primary = { title: 'Denominational constitution', url: 'https://example.org/c', strength: 'primary' };
  const found = checkDenominationItems(row('Certain', inferred)).filter(
    (f) => f.rule === 'authoring_certainty_inferred_attention',
  );
  assert.equal(found.length, 1);
  assert.equal(found[0].severity, 'warning');
  assert.equal(found[0].target, 'answer:Q1:certainty');
  assert.match(found[0].message, /certainty and evidence strength are independent/);
  assert.deepEqual(
    checkDenominationItems(row('Certain', primary)).filter(
      (f) => f.rule === 'authoring_certainty_inferred_attention',
    ),
    [],
  );
  assert.deepEqual(
    checkDenominationItems(row('Pretty Sure', inferred)).filter(
      (f) => f.rule === 'authoring_certainty_inferred_attention',
    ),
    [],
  );
});

test('applied authoring corpus is free of error-level rule violations (when the local corpus is present)', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.theocompass', 'authoring');
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  let errors = 0;
  for (const file of files) {
    const review = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    if (!review?.phase || !Array.isArray(review.items)) continue;
    for (const finding of checkAuthoringItems(review.phase, review.items)) {
      if (finding.severity !== 'error') continue;
      errors += 1;
      assert.fail(`${file}: [${finding.rule}] ${finding.target}: ${finding.message}`);
    }
  }
  assert.equal(errors, 0);
});
