import { AXIS_KEYS, CERTAINTY_LABELS, TOLERANCE_LABELS } from '../../../shared/rules/labels.js';
import { AXIS_ROWS } from '../../../shared/rules/scoring.js';
import { AUTHORING_LIMITS, TECHNICAL_TERMS } from '../../../shared/rules/authoring.js';
import { expectedTargets, scopeQuestions } from './apply.js';
import { phaseInfo, taskKeyOf } from './checklist.js';
export const BRIEF_DIGEST_VERSION = '2026-12-24.1';
export const ITEM_SCHEMA_TEXT =
  'SAVE SPARSELY: call tc_authoring_checklist_save({taskKey, proposals:[...]}) naming ONLY targets you change or that carry evidence/corrections. ' +
  'Each proposal: {target, value? (omit = keep current value; use this to attach citations), rationale? (required when value changes; <=50 words: what was checked and why), ' +
  'sources? [{title, url, strength}] or {title, inferred: true}, score? integer 0-10 review attention, label?}. ' +
  'The server expands proposals into the complete checklist (every target covered exactly once); omitted targets auto-keep the current value with score 1. ' +
  'Default scores: change 5, evidence-only keep 3. Score honestly: reserve 7-10 for genuine judgment calls (evidence conflicts, contested scoring, wording choices a human should confirm); use 0-6 for mechanical items that pass every deterministic check. ' +
  'source strength (written sources): primary = official denominational document; strong_secondary = settled scholarship; secondary = credible secondary source; contested = debated/contested scholarship. ' +
  'An inferred basis uses {title, inferred: true}: its title is a concise specific 10-25 word full-sentence explanation of WHY the stance follows from this body\'s known history, authorities, practices or explicit rejections (e.g. "Historians reconstruct their general afterlife framework from their strict adherence to Second Temple Judaism and their rejection of Pauline theology…"). It is shown to users verbatim: never a bare citation list, never "inferred from context", "no attestation" or "silence inferred". Silence and inference are different things: silence leaves the answer blank; an inferred stance selects an option. ' +
  'stored citation = http(s) URL, or an inferred basis; required on the answer_text/option_ids items of EVERY answered denomination row AND of EVERY silence row (it explains why the tradition is silent); never on certainty/tolerance items. ' +
  'To record a silence, propose answer_text: "" and option_ids: [] together, certainty/tolerance as one of the two silence pairs, and a citation explaining why the tradition is genuinely silent. ' +
  'NEVER treat an answer as neutral or use silence as a fallback for missing evidence: silence is not a midpoint, it scores as 50 (far from the poles, near centrist bodies). Order: primary source -> solid secondary source -> infer the most probable stance from the denomination\'s context (set certainty by how strongly the context supports the inference, from Not Sure to Certain; an inferred stance may be Certain if the contextual case is that strong; inferred citation whose title gives the specific explanation above). A silence is valid only when the most probable stance is genuinely silence (the question does not apply, or the tradition rejects its premise), with a source that explains the silence; "no attestation found" alone is never a reason for silence. ' +
  'CERTAINTY AND EVIDENCE STRENGTH ARE INDEPENDENT: certainty is how firmly the body holds the answer; source strength records how well it is attested. Never lower certainty merely because evidence is secondary/inferred or raise it merely because a source is primary. Judge certainty on its own and record evidence strength separately; review inferred-only evidence at high certainty as a warning, never an automatic rejection. Silences follow the same independence: hostile silence (Certain + Opposed) needs a citable explanation, not a particular source class; apathetic silence (Not Sure + Discerning) is allowed with the same evidence standard. ' +
  '(Full checklist mode still exists: items[] = {key, target, label, kind, score, before, value, rationale, sources}; before = current value, hidden = {hidden, scoring:[{option_id, score}]}.) ' +
  'Call tc_authoring_context once for the brief, then save with proposals. The platform renders the checklist for the user; never call tc_authoring_apply yourself.';
const LIMITS = `answer text <= ${AUTHORING_LIMITS.answerTextMaxWords} words (<=${AUTHORING_LIMITS.answerTextPreferredMaxWords} preferred), description <= ${AUTHORING_LIMITS.descriptionMaxWords} words (<=${AUTHORING_LIMITS.descriptionPreferredMaxWords} preferred), label <= ${AUTHORING_LIMITS.labelMaxWords} words (1-2 preferred)`;
const AXES = AXIS_ROWS.map((row) => ({
  key: row.canonical,
  label: row.label,
  score100: row.minLabel,
  score0: row.maxLabel,
}));
const HIDDEN_SCORING_RULES = [
  'One item per axis: target "axis:<Key>", value {hidden, scoring:[{option_id, score}]} listing every option exactly once; each is a number 0-100 or "N/A".',
  '100 = LEFT pole (axes[].score100), 0 = RIGHT pole (axes[].score0). Reserve 0 and 100 for options that genuinely sit at the poles; do not stretch a moderate set to the extremes.',
  "Score the option's operative claim in its full description, not its label or tone; score each axis independently. Check the order (closer to LEFT scores higher), then every adjacent gap against the real step between those options. Ties are allowed only when options genuinely hold the same stance; uncertainty or approximate spacing is never a reason to tie.",
  'All options tied on an axis -> drop it: hidden "N/A" and every option score "N/A". Any other tie pattern keeps the axis; on a dropped axis every cell and the hidden weight are "N/A" (never 0).',
  'Hidden weight = relevance/discrimination weight judged ONCE from the distinct values that remain and their spread (levels, range, gaps). Genuine ties lower it only through fewer distinct levels / narrower spread - no separate penalty, formula or discount. Any positive weight counts, including below 50; 0 is never a valid hidden weight.',
  'Keep a secondary but real axis at a lower positive weight; drop to "N/A" only when no defensible discrimination is left. Guidance bands: 90-100 very clean spread; 70-89 clear; 50-69 weak; below 50 weak but real. Rate discrimination, not the topic importance.',
  'The rationale (<=50 words) states the order/gap check, lists any tie groups and why they are equal, and why the base weight reflects the remaining distinct levels and spread.',
];
const DENOMINATION_RULES = [
  'denomination.family must be one of families[]. founded_year canonical forms only: "c. 1534", "1534–1540" (en dash), "1054; 1204". region_origin 1-4 words. description <=35 words (<=30 preferred); required when is_active is true. est_members_global is null or a single non-negative number and only set for active denominations. is_active is a boolean.',
  `One answer row per question in scope. An answered row (non-empty answer_text or option_ids) carries answer + certainty + tolerance. certainty in ${CERTAINTY_LABELS.join(' / ')}; tolerance in ${TOLERANCE_LABELS.join(' / ')}.`,
  'Silence (blank answer_text and empty option_ids) is allowed ONLY with certainty/tolerance exactly (Not Sure + Discerning) or (Certain + Opposed); every other blank-answer pair is invalid. A silence must be explained with at least one citable source on its answer:<QID>:answer_text or answer:<QID>:option_ids items — the source that documents the tradition\'s silence — or the save fails with authoring_silence_uncited. To record a silence from an existing answer, propose answer_text: "" and option_ids: [] together when option_ids are set.',
  'An absent row (no denomination_answers record yet for a question in scope) is incomplete legacy data — never a stance and never a silence; the earlier workflow dropped apathetic silence rows. Authoring and review may fill (edit) an absent row: record a stance with its sources, or an explicit silence row with its certainty/tolerance pair and a source explaining why. Never leave an in-scope row absent.',
  'Silence and inference are different things: silence leaves the answer blank; an inferred stance selects an option and carries an inferred citation whose title is the specific explanation of why. Inference does not set certainty or importance by rule: an inferred answer\'s tolerance (and therefore public importance) still ranges across the whole spectrum, from Extremely Accepting (non-essential) to Salvation issue (core dogma), according to how essential the stance is to this body; do not default inferred rows to one tier. NEVER treat an answer as neutral or default to silence when evidence is missing. Silence is not a neutral midpoint: it scores 50, far from pole positions and close to centrist bodies. Order of preference: primary source -> solid secondary source -> infer the most probable stance from the denomination\'s context (set certainty by how strongly the context supports the inference, from Not Sure to Certain; an inferred stance may be Certain if the contextual case is that strong; inferred citation whose title is a specific 10-25 word full-sentence explanation of WHY the stance follows from this body\'s known history, authorities, practices or rejections — never a bare citation list or "inferred from context"; a split is allowed when the body genuinely holds both). A silence is valid only when the most probable stance is genuinely silence — apathetic (the question does not apply) or hostile (the tradition rejects its premise) — and is justified by a source that explains why; "no attestation found" is not a reason for silence. Never leave an in-scope row unanswered.',
  "CERTAINTY AND EVIDENCE STRENGTH ARE INDEPENDENT: certainty is how firmly the body holds the answer; source strength records how well it is attested. Do not cap or raise certainty by source class; judge it separately and record evidence strength separately. An inferred stance may be Certain when the contextual case is strong; a primary source does not force Certain; review inferred-only evidence at high certainty as a warning, never an automatic rejection. A hostile silence (Certain + Opposed) needs a citable explanation, not a particular source class. certainty and tolerance carry no citations of their own.",
  'option_ids must come from the question\'s options[]. A split view (answer drawn from more than one option, or worded as a mix) lists every selected option id and carries evidence sources on the answer\'s answer_text/option_ids checklist items.',
  'Citations belong to the answer. Attach sources to answer:<QID>:answer_text or answer:<QID>:option_ids: {title, url, strength} with an http(s) URL and strength primary | strong_secondary | secondary | contested, or {title, inferred: true} for an inferred basis (title = the specific 10-25 word explanation of WHY the stance was inferred from the body\'s known history, authorities, practices or rejections; no URL; never a bare citation list, "no attestation" or "silence inferred"). A bare rule-document title is a working note, not a citation. EVERY answered row AND every silence row must carry at least one citable source on its answer items; for a silence it explains why the tradition is silent (rule authoring_silence_uncited). Attach citations as evidence-only proposals in the sparse save ({target, sources}) for rows whose value stays unchanged, including silence rows.',
  'Certainty and tolerance are judgments about the answer and are NEVER cited separately: put no sources on answer:<QID>:certainty or answer:<QID>:tolerance items - the plugin rejects a checklist that does and never stores such citations. Cite the statements you relied on on the answer items; explain the check in the rationale (<=50 words).',
];
export function digestFor(phase, { includeTechnicalWords = true } = {}) {
  if (phase === 'question-content') {
    const out = [
      `Limits: ${LIMITS}. At least ${AUTHORING_LIMITS.optionMinCount} options; keep the option ids and count exactly as in record.`,
      'Question wording, option answer texts and descriptions use plain language: technical theological words are rejected there (labels are exempt and may name the tradition). Keep the current wording when it already passes; use "change" only for a real improvement.',
    ];
    if (includeTechnicalWords) {
      out.push(`Banned technical words (question/answer/description): ${TECHNICAL_TERMS.join(', ')}. If in doubt, rephrase plainly.`);
    }
    out.push('Reviewer judgment stays with you: option exclusivity and coverage, clarity for a general reader, whether wording is accurate.');
    return out;
  }
  if (phase === 'question-hidden') return HIDDEN_SCORING_RULES;
  return DENOMINATION_RULES;
}
export function briefRecord(phase, record, scope = 'all') {
  if (phase === 'question-content') {
    return {
      id: record?.id ?? '',
      full_text: record?.full_text ?? '',
      category_code: record?.category_code ?? '',
      options: (Array.isArray(record?.options) ? record.options : []).map((option) => ({
        id: option.id,
        answer_text: option.answer_text ?? '',
        theological_label: option.theological_label ?? '',
        description: option.description ?? '',
      })),
    };
  }
  if (phase === 'question-hidden') {
    const hidden = record?.hidden_dimensions && typeof record.hidden_dimensions === 'object' ? record.hidden_dimensions : {};
    const axisValue = (raw) => (raw === null || raw === undefined || raw === '' ? 'N/A' : raw);
    return {
      id: record?.id ?? '',
      full_text: record?.full_text ?? '',
      axes: AXES,
      options: (Array.isArray(record?.options) ? record.options : []).map((option) => ({
        id: option.id,
        answer_text: option.answer_text ?? '',
        theological_label: option.theological_label ?? '',
        description: option.description ?? '',
        scoring: Object.fromEntries(
          AXIS_KEYS.map((axis) => [axis, axisValue(option?.scoring && typeof option.scoring === 'object' ? option.scoring[axis] : null)]),
        ),
      })),
      hidden_dimensions: Object.fromEntries(
        AXIS_KEYS.map((axis) => [axis, axisValue(Object.prototype.hasOwnProperty.call(hidden, axis) ? hidden[axis] : null)]),
      ),
    };
  }
  const data = record ?? {};
  const denomination = data.denomination ?? {};
  const questions = scope === 'metadata' ? [] : scopeQuestions(data.questions, scope);
  const answerByQuestion = new Map((Array.isArray(data.answers) ? data.answers : []).map((answer) => [answer.question_id, answer]));
  return {
    denomination: {
      name: denomination.name ?? '',
      family: denomination.family ?? '',
      founded_year: denomination.founded_year ?? '',
      region_origin: denomination.region_origin ?? '',
      description: denomination.description ?? '',
      est_members_global: denomination.est_members_global ?? null,
      is_active: denomination.is_active === true || denomination.is_active === 1 || denomination.is_active === '1',
    },
    families: Array.isArray(data.families) ? data.families : [],
    certainty_labels: CERTAINTY_LABELS,
    tolerance_labels: TOLERANCE_LABELS,
    questions: questions.map((question) => ({
      id: question.id,
      full_text: question.full_text ?? '',
      modes: question.modes ?? {},
      options: (question.options ?? []).map((option) => ({ id: option.id, answer_text: option.answer_text ?? '', theological_label: option.theological_label ?? '' })),
    })),
    answers: questions.map((question) => {
      const answer = answerByQuestion.get(question.id) ?? {};
      return {
        question_id: question.id,
        answer_text: answer.answer_text ?? '',
        certainty: answer.certainty ?? '',
        tolerance: answer.tolerance ?? '',
        option_ids: Array.isArray(answer.option_ids) ? answer.option_ids : [],
      };
    }),
  };
}
export function buildBrief({ phase, id, scope, record, rulesVersion = null, digestVersion = BRIEF_DIGEST_VERSION }) {
  const parsedScope = phase === 'denomination-data' ? scope ?? 'all' : undefined;
  const info = phaseInfo(phase);
  return {
    taskKey: taskKeyOf(phase, id, parsedScope),
    phase,
    title: info ? info.title : phase,
    scope: parsedScope ?? 'all',
    rules: { version: rulesVersion, digestVersion, section: info ? info.ruleSection : 'docs/DATA_AUTHORING_RULES.md' },
    digest: digestFor(phase),
    record: briefRecord(phase, record, parsedScope ?? 'all'),
    targets: expectedTargets(phase, record, parsedScope ?? 'all'),
  };
}
export const RULES_DOC = 'docs/DATA_AUTHORING_RULES.md';
