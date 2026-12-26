import { AXIS_KEYS } from '../../../shared/rules/labels.js';
import { AUTHORING_LIMITS } from '../../../shared/rules/authoring.js';

export const NEW_OPTION_PATTERN = /^new([1-9]\d*)$/;
export const OPTION_FIELDS = Object.freeze(['answer_text', 'description', 'theological_label']);

export function isNewOptionId(id) {
  return typeof id === 'string' && NEW_OPTION_PATTERN.test(id);
}
export function optionPlaceholderOrder(id) {
  const match = NEW_OPTION_PATTERN.exec(String(id));
  return match === null ? null : Number(match[1]);
}
export function placeholderOptionIdsFromItems(items) {
  const ids = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const [head, optionId] = String(item?.target ?? '').split(':');
    if (head === 'option' && isNewOptionId(optionId)) ids.add(optionId);
  }
  return [...ids].sort((a, b) => optionPlaceholderOrder(a) - optionPlaceholderOrder(b));
}
function isGeneratedAxisTemplate(before) {
  if (before === null || before === undefined) return true;
  if (typeof before !== 'object') return false;
  const blank = (raw) => raw === null || raw === undefined || raw === '' || raw === 'N/A';
  const scoring = Array.isArray(before.scoring) ? before.scoring : [];
  return blank(before.hidden) && scoring.every((entry) => blank(entry?.score));
}
export function looksGenerated(items) {
  const list = Array.isArray(items) ? items : [];
  if (placeholderOptionIdsFromItems(list).length > 0) return true;
  return (
    list.length > 0 &&
    list.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        item.kind === 'change' &&
        String(item.target ?? '').startsWith('axis:') &&
        isGeneratedAxisTemplate(item.before),
    )
  );
}
// A review whose mode was never bound (begin -> full-items checklist_save) must not fall back to
// review and auto-approve generated data: placeholder option targets or a complete all-new axis
// checklist identify generation without relying on the stored mode.
export function reviewModeOf(review) {
  if (review?.mode === 'generate' || review?.mode === 'mixed') return review.mode;
  if (placeholderOptionIdsFromItems(review?.items).length > 0) return 'generate';
  if (looksGenerated(review?.items) && review?.mode !== 'review') return 'generate';
  return 'review';
}
export function checklistMode(phase, items, modeBrief, boundMode) {
  const placeholderTargets = placeholderOptionIdsFromItems(items).length > 0;
  const derivedMode = placeholderTargets || looksGenerated(items) ? 'generate' : 'review';
  const generationPhase = phase === 'question-content' || phase === 'question-hidden';
  const knownMode = modeBrief?.mode ?? boundMode;
  const effectiveMode = generationPhase && placeholderTargets ? 'generate' : knownMode ?? derivedMode;
  return { derivedMode, effectiveMode, generationPhase };
}
export function scopeQuestions(questions, scope = 'all') {
  const list = Array.isArray(questions) ? questions : [];
  const modesOf = (question) => question?.modes ?? {};
  switch (scope) {
    case 'quick':
      return list.filter((question) => modesOf(question).quick === true);
    case 'standard-extra':
      return list.filter((question) => modesOf(question).standard === true && modesOf(question).quick !== true);
    case 'deep-extra':
      return list.filter(
        (question) =>
          modesOf(question).deep === true && modesOf(question).standard !== true && modesOf(question).quick !== true,
      );
    default:
      return [...list];
  }
}
export function isAnswerableQuestion(question) {
  const options = Array.isArray(question?.options) ? question.options : [];
  return options.length >= AUTHORING_LIMITS.optionMinCount;
}
export function deriveMode(phase, record, scope = 'all') {
  if (phase === 'question-content') {
    const options = Array.isArray(record?.options) ? record.options : [];
    return { ok: true, mode: options.length === 0 ? 'generate' : 'review' };
  }
  if (phase === 'question-hidden') {
    const options = Array.isArray(record?.options) ? record.options : [];
    if (options.length === 0) {
      return {
        ok: false,
        mode: null,
        error: 'question has no answer options yet — generate and apply question-content before scoring it.',
      };
    }
    const hidden = record?.hidden_dimensions;
    const hasHiddenRow = hidden !== null && hidden !== undefined && typeof hidden === 'object';
    if (!hasHiddenRow) {
      const cells = options.flatMap((option) => AXIS_KEYS.map((axis) => option?.scoring?.[axis]));
      const anyNonZero = cells.some((value) => value !== null && value !== undefined && Number(value) !== 0);
      if (anyNonZero) {
        return {
          ok: false,
          mode: null,
          error:
            'question has option scoring but no hidden-dimension row; it is partial data, neither unscored nor scored — repair it before authoring.',
        };
      }
      return { ok: true, mode: 'generate' };
    }
    const missingAxes = AXIS_KEYS.filter((axis) => !Object.prototype.hasOwnProperty.call(hidden, axis));
    const unscored = options.filter(
      (option) =>
        !option?.scoring ||
        typeof option.scoring !== 'object' ||
        AXIS_KEYS.some((axis) => !Object.prototype.hasOwnProperty.call(option.scoring, axis)),
    );
    if (missingAxes.length > 0 || unscored.length > 0) {
      return {
        ok: false,
        mode: null,
        error:
          'question has a hidden-dimension row but incomplete option scoring; it is partial data — repair it before authoring.',
      };
    }
    return { ok: true, mode: 'review' };
  }
  if (phase === 'denomination-data') {
    if (scope === 'metadata') return { ok: true, mode: 'review' };
    const questions = scopeQuestions(record?.questions, scope);
    const answered = new Set(
      (Array.isArray(record?.answers) ? record.answers : []).map((answer) => answer?.question_id).filter(Boolean),
    );
    const reviewQuestions = questions.filter((question) => answered.has(question.id));
    const generateQuestions = questions.filter(
      (question) => !answered.has(question.id) && isAnswerableQuestion(question),
    );
    const blockedQuestions = questions
      .filter((question) => !answered.has(question.id) && !isAnswerableQuestion(question))
      .map((question) => question.id);
    let mode = 'review';
    if (generateQuestions.length > 0 || blockedQuestions.length > 0) {
      mode = reviewQuestions.length === 0 ? 'generate' : 'mixed';
    }
    return {
      ok: true,
      mode,
      blockedQuestions,
      reviewQuestionCount: reviewQuestions.length,
      generateQuestionCount: generateQuestions.length,
    };
  }
  return { ok: false, mode: null, error: `unknown phase "${String(phase)}".` };
}
export function generationTargets(phase, record, scope = 'all', targets = [], mode = 'review') {
  if (phase === 'question-hidden') {
    return mode === 'generate' ? [...targets] : [];
  }
  if (phase === 'denomination-data') {
    if (mode !== 'generate' && mode !== 'mixed') return [];
    if (scope === 'metadata') return [];
    const answered = new Set(
      (Array.isArray(record?.answers) ? record.answers : []).map((answer) => answer?.question_id).filter(Boolean),
    );
    const questions = new Map(scopeQuestions(record?.questions, scope).map((question) => [question.id, question]));
    return targets.filter((target) => {
      const [head, qid] = String(target).split(':');
      if (head !== 'answer') return false;
      const question = questions.get(qid);
      return question !== undefined && !answered.has(qid) && isAnswerableQuestion(question);
    });
  }
  return [];
}


export const CONTENT_GENERATION_RULES = [
  'GENERATION mode: this question has no answer options yet. Generate the complete answer set from scratch: every in-scope piece is a change item with a value, a rationale (<=50 words: what was checked and why the value is right) and sources.',
  'Coverage — look at the 230 denominations before writing options: the brief record carries the denomination roster (record.denominations: id, name, family for every denomination). For each denomination decide what answer it would give to this question, group the denominations by that answer, and make sure every group has a matching option and no denomination is left uncovered. Avoid underfitting (an option so broad it merges genuinely distinct views) and overfitting (an option so narrow it only fits one minor group). Options are mutually exclusive, cover the whole field of possible Christian answers, and use consistent grammar, capitalisation and punctuation; typically 4-12 options (at least 2).',
  'Address the generated options as option:new1..newN:<field> with consecutive ids new1..newN (no gaps, no reordering), each with all three fields answer_text, description and theological_label. Those ids are placeholders; the server assigns the real option ids when the item is applied. Never reuse an existing option id here.',
  'Question wording: keep the current full_text when it already passes, or propose an improved one. Each option answer_text is one short plain sentence that answers the question; description says what the stance is and its essential details; theological_label (<=4 words) is the only field where technical theological words belong.',
];
export const SCORING_GENERATION_RULES = [
  'GENERATION mode: this question has no hidden-dimension weights or option scoring yet. Score every generated option on all 12 axes: one item per axis with value {hidden, scoring:[{option_id, score}]} listing every option exactly once. Every item is a change with a rationale and sources; no keep shortcut.',
  'Use the real option ids from the brief record options list. A not-approved axis stays dropped: hidden "N/A" and every option score "N/A".',
];
export const DENOMINATION_GENERATION_RULES = (blockedQuestions) => [
  'GENERATION: questions without an answer row yet (no entry in record.answers) are new data. Record a stance with sources, or an explicit silence row with its certainty/tolerance pair and a source explaining why — never leave an in-scope question absent.',
  ...(blockedQuestions.length > 0
    ? [
        `Questions not answerable yet because they have fewer than 2 answer options (run question-content and question-hidden generation for them first, then come back): ${blockedQuestions.join(', ')}.`,
      ]
    : []),
];

export const HIDDEN_SCORING_RULES = [
  'One item per axis: target "axis:<Key>", value {hidden, scoring:[{option_id, score}]} listing every option exactly once; each is a number 0-100 or "N/A".',
  '100 = LEFT pole (axes[].score100), 0 = RIGHT pole (axes[].score0). Reserve 0 and 100 for options that genuinely sit at the poles; do not stretch a moderate set to the extremes.',
  "Score the option's operative claim in its full description, not its label or tone; score each axis independently. Check the order (closer to LEFT scores higher), then every adjacent gap against the real step between those options. Ties are allowed only when options genuinely hold the same stance; uncertainty or approximate spacing is never a reason to tie.",
  'All options tied on an axis -> drop it: hidden "N/A" and every option score "N/A". Any other tie pattern keeps the axis; on a dropped axis every cell and the hidden weight are "N/A" (never 0).',
  'Hidden weight = relevance/discrimination weight judged ONCE from the distinct values that remain and their spread (levels, range, gaps). Genuine ties lower it only through fewer distinct levels / narrower spread - no separate penalty, formula or discount. Any positive weight counts, including below 50; 0 is never a valid hidden weight.',
  'Keep a secondary but real axis at a lower positive weight; drop to "N/A" only when no defensible discrimination is left. Guidance bands: 90-100 very clean spread; 70-89 clear; 50-69 weak; below 50 weak but real. Rate discrimination, not the topic importance.',
  'The rationale (<=50 words) states the order/gap check, lists any tie groups and why they are equal, and why the base weight reflects the remaining distinct levels and spread.',
];

export const GENERATION_BEGIN_DESC =
  'The mode is never passed: tc_authoring_context derives it from the stored record — a question with no options yet (question-content generation), one with no hidden-dimension scoring yet (question-hidden generation), or a denomination slice with unanswered questions (per-question generation mixed with review) is generated, not reviewed. ';
export const GENERATION_SAVE_DESC =
  'Generation mode (derived by tc_authoring_context): for question-content declare the generated options as option:new1..newN:<field> with consecutive ids new1..newN and all three fields each, plus question:text, every proposal carrying a value (no keep shortcut, no auto-keep); placeholder ids become real option ids on apply. Question-hidden and denomination-data generation must propose every new-data target explicitly with a value. ';
export const GENERATION_DECIDE_DESC =
  'Generation auto-approval policy: question-content and question-hidden generation never auto-approve (every generated item needs an explicit Implement); denomination-data generation auto-approves deterministic-clean listed items under the same rule as reviews.';

export function cachedBriefUsable(cached, existing, digestVersion, schema) {
  return (
    cached !== null &&
    cached.digestVersion === digestVersion &&
    cached.schema === schema &&
    cached.scope === (existing.scope ?? 'all') &&
    cached.phase === existing.phase &&
    (cached.mode === 'review' || cached.mode === 'generate' || cached.mode === 'mixed')
  );
}

export function generationGaps(phase, items) {
  const gaps = [];
  const byTarget = new Map(items.map((item) => [String(item.target).toLowerCase(), item]));
  if (phase === 'question-hidden') {
    for (const axis of AXIS_KEYS) {
      const item = byTarget.get(`axis:${axis}`.toLowerCase());
      if (!item) gaps.push(`missing generated target axis:${axis}`);
      else if (item.kind !== 'change') gaps.push(`axis:${axis} must be a change item carrying the generated scoring`);
    }
    return gaps;
  }
  if (phase !== 'question-content') return gaps;
  const placeholders = placeholderOptionIdsFromItems(items);
  if (placeholders.length < 2) gaps.push(`at least 2 generated options are required (found ${placeholders.length})`);
  const order = placeholders.map(optionPlaceholderOrder);
  if (order.some((n, index) => n !== index + 1)) gaps.push('option placeholders must be consecutive new1..newN');
  const expected = new Set(['question:text']);
  for (const id of placeholders) for (const field of OPTION_FIELDS) expected.add(`option:${id}:${field}`);
  for (const target of expected) {
    const item = byTarget.get(target);
    if (!item) gaps.push(`missing generated target ${target}`);
    else if (target !== 'question:text' && (item.kind !== 'change' || typeof item.value !== 'string' || item.value.trim() === '')) {
      gaps.push(`${target} must be a change item with a non-empty generated value`);
    } else if (typeof item.value !== 'string' || item.value.trim() === '') {
      gaps.push(`${target} needs a non-empty generated value`);
    }
  }
  for (const item of items) {
    if (!expected.has(String(item.target).toLowerCase())) gaps.push(`unexpected target ${item.target} in generation`);
  }
  return gaps;
}
