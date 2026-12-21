/**
 * Compact per-entity authoring brief: everything a worker needs for one
 * review in a single tool result — the in-scope current values, the exact
 * targets it must cover, the checklist item schema and a short digest of the
 * deterministic rules (shared/rules/authoring.js + DATA_AUTHORING_RULES.md).
 *
 * It replaces reading the whole 5,000-word rules document and shelling out to
 * query the admin API for every entity. Reviewer-judgement guidance stays in
 * the digest as bullets; the hard checks are the same functions that reject
 * the save / apply, so the digest cannot drift from them.
 *
 * @module theocompass-authoring/brief
 */
import { AXIS_KEYS, CERTAINTY_LABELS, TOLERANCE_LABELS } from '../../../shared/rules/labels.js';
import { AXIS_ROWS } from '../../../shared/rules/scoring.js';
import { AUTHORING_LIMITS, TECHNICAL_TERMS } from '../../../shared/rules/authoring.js';
import { expectedTargets, scopeQuestions } from './apply.js';
import { phaseInfo, taskKeyOf } from './checklist.js';

/** Bump when the digest wording or item contract changes, to invalidate cached briefs. */
export const BRIEF_DIGEST_VERSION = '2026-12-21.3';

/** Checklist item contract, shared by every phase. */
export const ITEM_SCHEMA_TEXT =
  'items[] = {key: unique string, target: one of targets[], label: short human label, ' +
  'kind: "change" | "keep" (keep iff value deep-equals before), score: integer 0-10 review attention ' +
  '(7-10 = judgment item the reviewer sees as a card; below 7 = deterministic-clean, shown in a plain list and auto-approved on submit unless a deterministic rule error flags it; soft preferred-length warnings never open a card), before: current value exactly as in record, value: proposed value ' +
  '(= before for keep; hidden = {hidden, scoring:[{option_id, score}]}), rationale: <=50 words (what was checked and why the value is right), ' +
  'sources: [{title, url?}] (authoritative reference; required for a split-view answer)}. ' +
  'Score honestly: reserve 7-10 for genuine judgment calls (evidence conflicts, contested scoring, wording choices a human should confirm); use 0-6 for mechanical items that pass every deterministic check. ' +
  'Call tc_authoring_begin once, then tc_authoring_checklist_save({taskKey, items}) with EVERY target covered exactly once. The platform renders the checklist for the user; never call tc_authoring_apply yourself.';

/** The hard content limits, rendered from the shared constants. */
const LIMITS = `answer text <= ${AUTHORING_LIMITS.answerTextMaxWords} words (<=${AUTHORING_LIMITS.answerTextPreferredMaxWords} preferred), description <= ${AUTHORING_LIMITS.descriptionMaxWords} words (<=${AUTHORING_LIMITS.descriptionPreferredMaxWords} preferred), label <= ${AUTHORING_LIMITS.labelMaxWords} words (1-2 preferred)`;

/** Axis rows in brief form: canonical key, display label, and the 100/0 poles. */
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
  'Silence (blank answer_text and empty option_ids) is allowed ONLY with certainty/tolerance exactly (Not Sure + Discerning) or (Certain + Opposed); every other blank-answer pair is invalid.',
  "Certainty caps: Certain only for the denomination's own settled/primary teaching; Pretty Sure for credible secondary sources; Leaning for debated, unclear or inferred answers. An inference is never Certain.",
  'option_ids must come from the question\'s options[]. A split view (answer drawn from more than one option, or worded as a mix) lists every selected option id and carries evidence sources on the answer\'s checklist items.',
  'sources: cite the statements you relied on (title + url when available) on each item; explain the check in the rationale (<=50 words).',
];

/**
 * Rules digest for one phase, in review order.
 * @param {'question-content'|'question-hidden'|'denomination-data'} phase
 * @param {{includeTechnicalWords?: boolean}} [options]
 * @returns {string[]}
 */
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

/**
 * Compact current record for one phase.
 * @param {string} phase
 * @param {any} record Admin GET record (question phases) or data (denomination-data).
 * @param {string} [scope] Denomination scope.
 */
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

/**
 * Build the complete brief for one entity.
 * @param {{phase: string, id: string, scope?: string, record: any, rulesVersion?: string|null, digestVersion?: string}} input
 */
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

/** Checked-in rules doc whose hash pins the digest to a revision. */
export const RULES_DOC = 'docs/DATA_AUTHORING_RULES.md';
