/**
 * Turn approved checklist items into admin-API request bodies.
 *
 * The planner is pure: it receives the current record (as returned by the
 * admin GET endpoint) and the items the user marked `implement`, and returns
 * either a ready-to-send `{method, path, body}` or per-item errors. Nothing is
 * written here; `lib/index.js` performs the request through the admin client.
 *
 * Target grammar (one item = one piece of data):
 *   question content : question:text, option:<OPTION_ID>:answer_text|description|theological_label
 *   hidden scoring   : axis:<AxisKey> (one item per dimension, value {hidden, scoring}: the
 *                      dimension weight 0-100 or "N/A" AND the answer scoring list
 *                      [{option_id, score}] for every option, score 0-100 or "N/A"). Both
 *                      halves travel together in the same approved item.
 *   denomination     : denomination:name|family|founded_year|region_origin|description|est_members_global|is_active
 *                      answer:<QUESTION_ID>:answer_text|certainty|tolerance|option_ids
 *
 * Nothing else is applied: creating/removing options and the rest of the
 * question metadata are outside this plugin's write path. Citations travel
 * beside the plan: `sourceRowsFromItems` turns approved items' sources into
 * `source_refs` rows that `lib/execute.js` persists after the plan's own
 * writes. Only sources with an http(s) URL become stored citations (rule and
 * document references stay review rationale), plus explicitly inferred bases.
 *
 * @module theocompass-authoring/apply
 */

import { ALLOWED_LABELS, AXIS_KEYS } from '../../../shared/rules/labels.js';
import { isCitableSource, selectedOptionText, sourceStrengthOf } from '../../../shared/rules/index.js';
import { silenceKind } from '../../../shared/rules/authoring.js';

const HIDDEN_NA = 'N/A';

/** @typedef {{key: string, target: string, value: unknown}} Item */

/**
 * @param {string} id Question or denomination id.
 * @returns {string}
 */
function questionPath(id) {
  return `/api/admin/questions/${encodeURIComponent(id)}`;
}

/**
 * @param {string} id
 * @returns {string}
 */
function denominationPath(id) {
  return `/api/admin/denominations/${encodeURIComponent(id)}`;
}

/**
 * @param {Item[]} items
 * @returns {Record<string, Item[]>}
 */
function groupBy(items) {
  const groups = {};
  for (const item of items) {
    const head = item.target.split(':')[0];
    (groups[head] ??= []).push(item);
  }
  return groups;
}

/**
 * Plan the PATCH for a `question-content` task.
 * @param {string} id Question id.
 * @param {object} record Admin GET `record`.
 * @param {Item[]} items Implemented items.
 * @returns {{ok: true, method: 'PATCH', path: string, body: object, applied: Item[]} | {ok: false, errors: Array<{key: string, message: string}>}}
 */
export function planQuestionContent(id, record, items) {
  const errors = [];
  const options = (Array.isArray(record?.options) ? record.options : []).map((option) => ({
    id: option.id,
    answer_text: option.answer_text ?? '',
    theological_label: option.theological_label ?? '',
    description: option.description ?? '',
  }));
  const byId = new Map(options.map((option) => [option.id, option]));
  const applied = [];
  const allowedFields = ['answer_text', 'description', 'theological_label'];
  let fullText = null;
  for (const item of items) {
    if (item.target === 'question:text') {
      if (typeof item.value !== 'string' || item.value.trim() === '') {
        errors.push({ key: item.key, message: 'value for question:text must be a non-empty string.' });
        continue;
      }
      fullText = item.value.trim();
      applied.push(item);
      continue;
    }
    const [head, optionId, field] = item.target.split(':');
    if (head !== 'option' || !optionId || !field || !allowedFields.includes(field)) {
      errors.push({ key: item.key, message: `unsupported target "${item.target}" for question content.` });
      continue;
    }
    const option = byId.get(optionId);
    if (option === undefined) {
      errors.push({ key: item.key, message: `option ${optionId} is not on question ${id}.` });
      continue;
    }
    if (typeof item.value !== 'string') {
      errors.push({ key: item.key, message: `value for ${item.target} must be a string.` });
      continue;
    }
    const value = item.value.trim();
    if (field !== 'description' && value === '') {
      errors.push({ key: item.key, message: `value for ${item.target} must not be empty.` });
      continue;
    }
    option[field] = value;
    applied.push(item);
  }
  if (errors.length > 0) return { ok: false, errors };
  const body = fullText === null ? { options } : { full_text: fullText, options };
  return { ok: true, method: 'PATCH', path: questionPath(id), body, applied };
}

/**
 * Normalize one 0-100 or "N/A" axis value. Returns `{ok: true, value}` or `{ok: false}`.
 * @param {unknown} raw
 * @returns {{ok: true, value: number | 'N/A'} | {ok: false}}
 */
function axisValue(raw) {
  if (raw === null || (typeof raw === 'string' && raw.trim().toUpperCase() === HIDDEN_NA)) {
    return { ok: true, value: HIDDEN_NA };
  }
  const text = typeof raw === 'string' ? raw.trim() : raw;
  const number = typeof text === 'number' ? text : Number(text);
  if ((typeof text !== 'number' && (typeof text !== 'string' || text === '')) || !Number.isFinite(number) || number < 0 || number > 100) {
    return { ok: false };
  }
  return { ok: true, value: number };
}

/**
 * Plan the PATCHes for a `question-hidden` task. The task owns two linked
 * pieces of data per axis, carried together in one item (`axis:<AxisKey>`,
 * value `{hidden, scoring}`): the question's hidden-dimension weight (0-100
 * or N/A) and the answer scoring list (every option's 0-100 score, or N/A
 * when the axis does not apply). The approved axis items feed both admin
 * endpoints: first the scoring matrix, then the hidden weights.
 * @param {string} id Question id.
 * @param {object} record Admin GET `record` (uses `hidden_dimensions` and `options[].scoring`).
 * @param {Item[]} items Implemented items.
 * @returns {{ok: true, requests: Array<{method: 'PATCH', path: string, body: object, applied: Item[]}>, method?: 'PATCH', path?: string, body?: object, applied: Item[]} | {ok: false, errors: Array<{key: string, message: string}>}}
 */
export function planQuestionHidden(id, record, items) {
  const errors = [];
  const current = record?.hidden_dimensions ?? null;
  /** @type {Record<string, unknown>} */
  const axes = {};
  for (const axis of AXIS_KEYS) {
    const value = current && typeof current === 'object' ? current[axis] : null;
    axes[axis] = value === null || value === undefined ? HIDDEN_NA : value;
  }
  const canonical = new Map(AXIS_KEYS.map((axis) => [axis.toLowerCase(), axis]));
  const optionIds = (Array.isArray(record?.options) ? record.options : []).map((option) => option.id);
  /** @type {Record<string, Record<string, unknown>>} */
  const options = {};
  for (const option of Array.isArray(record?.options) ? record.options : []) {
    options[option.id] = {};
    for (const axis of AXIS_KEYS) {
      const value = option?.scoring && typeof option.scoring === 'object' ? option.scoring[axis] : null;
      options[option.id][axis] = value === null || value === undefined ? HIDDEN_NA : value;
    }
  }
  const applied = [];
  for (const item of items) {
    const [head, rawAxis] = String(item.target).split(':');
    const axis = head === 'axis' && typeof rawAxis === 'string' ? canonical.get(rawAxis.toLowerCase()) : undefined;
    if (axis === undefined) {
      errors.push({ key: item.key, message: `unsupported target "${item.target}" for hidden scoring (use axis:<AxisKey>).` });
      continue;
    }
    const value = item.value;
    if (!value || typeof value !== 'object' || Array.isArray(value) || !('hidden' in value) || !Array.isArray(value.scoring)) {
      errors.push({ key: item.key, message: `value for axis:${axis} must be {hidden, scoring: [...]} — the dimension weight and one score per option.` });
      continue;
    }
    const hiddenParsed = axisValue(value.hidden);
    if (!hiddenParsed.ok) {
      errors.push({ key: item.key, message: `hidden weight for axis:${axis} must be a number 0-100 or "N/A".` });
      continue;
    }
    // scoring — one entry per option on the question, each with score 0-100 or "N/A".
    const seen = new Map();
    const itemErrors = [];
    for (const entry of value.scoring) {
      const optionId = entry && typeof entry === 'object' ? entry.option_id ?? entry.optionId : undefined;
      if (!optionIds.includes(optionId)) {
        itemErrors.push(`option ${String(optionId)} is not on question ${id}`);
        continue;
      }
      if (seen.has(optionId)) {
        itemErrors.push(`option ${optionId} is listed twice`);
        continue;
      }
      const parsed = axisValue(entry.score);
      if (!parsed.ok) {
        itemErrors.push(`score for ${optionId} must be a number 0-100 or "N/A"`);
        continue;
      }
      seen.set(optionId, parsed.value);
    }
    for (const optionId of optionIds) {
      if (!seen.has(optionId)) itemErrors.push(`score for option ${optionId} is missing`);
    }
    if (itemErrors.length > 0) {
      errors.push({ key: item.key, message: `scoring for axis:${axis} is invalid: ${itemErrors.join('; ')}.` });
      continue;
    }
    axes[axis] = hiddenParsed.value;
    for (const optionId of optionIds) options[optionId][axis] = seen.get(optionId);
    applied.push(item);
  }
  if (errors.length > 0) return { ok: false, errors };
  // The admin API keeps the matrix and the hidden weights behind separate
  // endpoints. One approved axis item feeds both, so both requests are made.
  /** @type {Array<{method: 'PATCH', path: string, body: object, applied: Item[]}>} */
  const requests = [];
  requests.push({ method: 'PATCH', path: `${questionPath(id)}/scoring`, body: { options }, applied });
  requests.push({ method: 'PATCH', path: `${questionPath(id)}/hidden`, body: { axes }, applied });
  return { ok: true, requests, applied };
}

const PROFILE_FIELDS = ['name', 'family', 'founded_year', 'region_origin', 'description', 'est_members_global', 'is_active'];
const ANSWER_FIELDS = ['answer_text', 'certainty', 'tolerance', 'option_ids'];

/**
 * Denomination questions whose mode flags fall inside a review scope. The
 * flags nest (quick ⊆ standard ⊆ deep): "standard-extra" is what standard
 * adds over quick, "deep-extra" what deep adds over standard and quick.
 * @param {Array<{modes?: {quick?: boolean, standard?: boolean, deep?: boolean}}>} questions Admin GET `questions`.
 * @param {string} [scope] Scope name; `all` (or omitted) means every question.
 * @returns {Array<object>}
 */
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
        (question) => modesOf(question).deep === true && modesOf(question).standard !== true && modesOf(question).quick !== true,
      );
    default:
      return [...list];
  }
}

/**
 * Plan the PATCH for a `denomination-data` task.
 * @param {string} id Denomination id.
 * @param {object} data Admin GET `data` ({denomination, answers, questions}).
 * @param {Item[]} items Implemented items.
 * @returns {{ok: true, method: 'PATCH', path: string, body: object, applied: Item[]} | {ok: false, errors: Array<{key: string, message: string}>}}
 */
export function planDenomination(id, data, items) {
  const errors = [];
  const body = {};
  const applied = [];

  /** @type {Map<string, {question_id: string, answer_text: string, certainty: string, tolerance: string, option_ids: string[]}>} */
  const answers = new Map();
  for (const answer of Array.isArray(data?.answers) ? data.answers : []) {
    answers.set(answer.question_id, {
      question_id: answer.question_id,
      answer_text: answer.answer_text ?? '',
      certainty: answer.certainty ?? '',
      tolerance: answer.tolerance ?? '',
      option_ids: Array.isArray(answer.option_ids) ? [...answer.option_ids] : [],
    });
  }
  const questions = new Map((Array.isArray(data?.questions) ? data.questions : []).map((q) => [q.id, q]));
  /** @type {Map<string, string[]>} question -> fields with implemented items */
  const touched = new Map();
  // A question whose option_ids are approved keeps them even when its
  // answer_text item is applied in the same batch (order-independent).
  const optionIdsTouched = new Set();
  for (const item of items) {
    const parts = item.target.split(':');
    if (parts[0] === 'answer' && parts.length === 3 && parts[2] === 'option_ids') optionIdsTouched.add(parts[1]);
  }

  for (const item of items) {
    const parts = item.target.split(':');
    if (parts[0] === 'denomination') {
      const field = parts[1];
      if (!PROFILE_FIELDS.includes(field) || parts.length !== 2) {
        errors.push({ key: item.key, message: `unsupported target "${item.target}" for denomination data.` });
        continue;
      }
      const value = item.value;
      if (field === 'is_active') {
        if (typeof value !== 'boolean') {
          errors.push({ key: item.key, message: 'is_active must be true or false.' });
          continue;
        }
        body.is_active = value;
        applied.push(item);
        continue;
      }
      if (field === 'est_members_global') {
        if (value === null || value === '') {
          body.est_members_global = null;
          applied.push(item);
          continue;
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          errors.push({ key: item.key, message: 'est_members_global must be a finite number of members (or null); ranges are not accepted by the admin API.' });
          continue;
        }
        body.est_members_global = value;
        applied.push(item);
        continue;
      }
      if (typeof value !== 'string') {
        errors.push({ key: item.key, message: `${field} must be a string.` });
        continue;
      }
      const text = value.trim();
      if ((field === 'name' || field === 'family' || field === 'description') && text === '') {
        errors.push({ key: item.key, message: `${field} must not be empty.` });
        continue;
      }
      body[field] = text;
      applied.push(item);
      continue;
    }
    if (parts[0] === 'answer' && parts.length === 3) {
      const qid = parts[1];
      const field = parts[2];
      if (!ANSWER_FIELDS.includes(field)) {
        errors.push({ key: item.key, message: `unsupported answer field "${field}" (use answer:<QID>:answer_text|certainty|tolerance|option_ids).` });
        continue;
      }
      const question = questions.get(qid);
      if (question === undefined) {
        errors.push({ key: item.key, message: `question ${qid} was not found.` });
        continue;
      }
      let answer = answers.get(qid);
      if (answer === undefined) {
        answer = { question_id: qid, answer_text: '', certainty: '', tolerance: '', option_ids: [] };
        answers.set(qid, answer);
      }
      const value = item.value;
      if ((field === 'certainty' || field === 'tolerance') && Array.isArray(item.sources) && item.sources.length > 0) {
        errors.push({
          key: item.key,
          message: `${field} for ${qid} carries sources; certainty and tolerance are judgments about the answer and are not cited separately. Attach sources to answer:${qid}:answer_text or answer:${qid}:option_ids instead.`,
        });
        continue;
      }
      if (field === 'certainty' || field === 'tolerance') {
        const allowed = ALLOWED_LABELS[field];
        if (typeof value !== 'string' || (value !== '' && !allowed.includes(value))) {
          errors.push({ key: item.key, message: `${field} for ${qid} must be one of: ${allowed.join(', ')} (or "" to clear).` });
          continue;
        }
        answer[field] = value;
        applied.push(item);
        (touched.get(qid) ?? touched.set(qid, []).get(qid)).push(field);
        continue;
      }
      if (field === 'answer_text') {
        if (typeof value !== 'string') {
          errors.push({ key: item.key, message: 'answer_text must be a string.' });
          continue;
        }
        const text = value.trim();
        if (text === '') {
          // Clearing the text is allowed: the row is meant to become blank.
          // When option_ids are approved in the same batch the end-of-plan
          // check below reconciles the two; without them the row is a valid
          // silence only for one of the two rule-shaped pairs (§3.2).
          answer.answer_text = '';
          if (!optionIdsTouched.has(qid)) answer.option_ids = [];
          (touched.get(qid) ?? touched.set(qid, []).get(qid)).push(field);
          applied.push(item);
          continue;
        }
        answer.answer_text = text;
        if (!optionIdsTouched.has(qid)) answer.option_ids = [];
        applied.push(item);
        (touched.get(qid) ?? touched.set(qid, []).get(qid)).push(field);
        continue;
      }
      // option_ids
      if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string' || entry.trim() === '')) {
        errors.push({ key: item.key, message: 'option_ids must be an array of option ids.' });
        continue;
      }
      const known = new Set((question.options ?? []).map((option) => option.id));
      const unknown = value.find((entry) => !known.has(entry));
      if (unknown !== undefined) {
        errors.push({ key: item.key, message: `option ${unknown} is not on question ${qid}.` });
        continue;
      }
      answer.option_ids = [...value];
      applied.push(item);
      (touched.get(qid) ?? touched.set(qid, []).get(qid)).push(field);
      continue;
    }
    errors.push({ key: item.key, message: `unsupported target "${item.target}" for denomination data.` });
  }

  // An answer is either option-backed (the server derives the display text
  // from option_ids) or free text. Both in one batch is accepted only when the
  // approved text is exactly what the approved option_ids resolve to.
  for (const [qid, fields] of touched) {
    if (fields.includes('answer_text') && fields.includes('option_ids')) {
      const answer = answers.get(qid);
      const blank = answer.answer_text === '' && answer.option_ids.length === 0;
      if (blank) {
        // Both sides were cleared to record a silence; fall through to the
        // silence-pair check below.
      } else if (answer.answer_text !== '' && answer.option_ids.length === 0) {
        errors.push({
          key: '',
          message: `question ${qid} clears option_ids but keeps its answer text; approve answer_text: "" in the same batch to record a silence, or keep matching option_ids.`,
        });
        continue;
      } else {
        const question = questions.get(qid);
        const derived = selectedOptionText(
          answer.option_ids,
          (question.options ?? []).map((option) => ({ id: option.id, answer_text: option.answer_text ?? '' })),
        );
        if (derived === '' || derived !== answer.answer_text) {
          errors.push({
            key: '',
            message: `question ${qid} approves both answer_text and option_ids, but the text does not match the selected options; pick one representation or make them agree.`,
          });
        }
        continue;
      }
    } else if (fields.includes('option_ids')) {
      const answer = answers.get(qid);
      if (answer.answer_text !== '' && answer.option_ids.length === 0) {
        errors.push({
          key: '',
          message: `question ${qid} clears option_ids but keeps its answer text; approve answer_text: "" in the same batch to record a silence, or keep matching option_ids.`,
        });
        continue;
      }
    }
    const answer = answers.get(qid);
    if (answer && answer.answer_text === '' && answer.option_ids.length === 0) {
      // A deliberately blank answer is a valid silence only in one of the two
      // rule-shaped pairs (§3.2); anything else is an unfinished answer.
      if (silenceKind(answer.certainty, answer.tolerance) === null) {
        errors.push({
          key: '',
          message: `question ${qid} would end up with an empty answer; add option_ids or answer_text, or set the labels to a silence pair (Not Sure + Discerning, or Certain + Opposed).`,
        });
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  if (touched.size > 0) {
    body.answers = [...answers.values()].sort((a, b) => a.question_id.localeCompare(b.question_id));
  }
  if (Object.keys(body).length === 0) {
    return { ok: false, errors: [{ key: '', message: 'no supported items to apply.' }] };
  }
  return { ok: true, method: 'PATCH', path: denominationPath(id), body, applied };
}

/**
 * Targets the checklist for a task is expected to cover, so that a review or
 * generate pass cannot silently omit a piece of data.
 *
 * question-content: the question wording plus answer_text, description and
 * theological_label of every current option.
 * question-hidden: all 12 dimension axes.
 * denomination-data: the profile fields plus, for every question in the
 * review scope, its four answer fields (answer_text, certainty, tolerance,
 * option_ids). Scopes: all (default), metadata, quick, standard-extra,
 * deep-extra.
 *
 * @param {string} phase Task phase.
 * @param {object} record Admin GET `record` (for question phases).
 * @param {string} [scope] Denomination scope.
 * @returns {string[]} Targets that must appear in the checklist.
 */
/** Denomination columns that a `denomination:<field>` item can cite. */
const CITABLE_RECORD_FIELDS = new Set([
  'name',
  'family',
  'founded_year',
  'region_origin',
  'description',
  'est_members_global',
  'is_active',
]);

/**
 * The `source_refs.field_name` an answer item's sources are stored under.
 * Citations belong to the answer alone: certainty and tolerance are judgments
 * about the answer and are never cited separately, so only answer_text and
 * option_ids map to the `answer` bucket.
 */
function answerSourceField(sub) {
  if (sub === 'answer_text' || sub === 'option_ids') return 'answer';
  return null;
}

/**
 * Turn the sources attached to approved items into `source_refs` rows.
 *
 * Pure: nothing is written here. Rows are deduplicated within the call; the
 * caller compares them against what the admin API already stores, which makes
 * persisting them idempotent. A source without an http(s) URL is only kept
 * when it is explicitly marked `{inferred: true}` (an inferred basis carries
 * the basis in citation_text and no URL); plain rule references are dropped.
 *
 * @param {'question-content'|'question-hidden'|'denomination-data'} phase
 * @param {string} id Question id or denomination id of the review.
 * @param {Array<{target: string, sources?: unknown[], value?: unknown}>} items Approved items (change or keep).
 * @returns {Array<{table_name: string, row_id: string, field_name: string | null, citation_text: string, url: string | null, retrieved_at: null, is_inferred: 0 | 1, source_strength: string}>}
 */
export function sourceRowsFromItems(phase, id, items) {
  const rows = [];
  const seen = new Set();
  const push = (table_name, row_id, field_name, raw) => {
    // One definition of a stored citation (shared with the authoring rules):
    // a written source with an http(s) URL, or an inferred basis flagged
    // inferred: true. A bare title is a rule/document reference, not a citation.
    if (!isCitableSource(raw)) return;
    let row;
    const source_strength = sourceStrengthOf(raw) ?? 'secondary';
    if (raw.inferred === true) {
      const basis = String(raw.title).trim();
      row = { table_name, row_id, field_name, citation_text: basis, url: null, retrieved_at: null, is_inferred: 1, source_strength };
    } else {
      const url = String(raw.url).trim();
      const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
      row = { table_name, row_id, field_name, citation_text: title || url, url, retrieved_at: null, is_inferred: 0, source_strength };
    }
    const note = typeof raw?.description === 'string' ? raw.description.trim() : '';
    if (note !== '') row.description = note;
    const key = [row.table_name, row.row_id, row.field_name ?? '', row.citation_text, row.url ?? '', row.is_inferred, row.source_strength].join('\u0000');
    if (seen.has(key)) return;
    seen.add(key);
    rows.push(row);
  };
  for (const item of items ?? []) {
    const sources = Array.isArray(item?.sources) ? item.sources : [];
    if (sources.length === 0) continue;
    const target = typeof item.target === 'string' ? item.target : '';
    for (const source of sources) {
      if (phase === 'question-content') {
        if (target === 'question:text') {
          push('questions', id, null, source);
          continue;
        }
        const [head, optionId, field] = target.split(':');
        if (head === 'option' && optionId && ['answer_text', 'description', 'theological_label'].includes(field)) {
          push('answer_options', optionId, field, source);
        }
      } else if (phase === 'question-hidden') {
        const [head, axis] = target.split(':');
        if (head !== 'axis' || !axis) continue;
        push('hidden_dimensions', id, axis, source);
        const scoring = Array.isArray(item.value?.scoring) ? item.value.scoring : [];
        for (const entry of scoring) {
          const optionId = typeof entry?.option_id === 'string' ? entry.option_id : '';
          if (optionId !== '' && entry.score !== 'N/A' && entry.score !== null && entry.score !== undefined) {
            push('answer_scoring', optionId, axis, source);
          }
        }
      } else if (phase === 'denomination-data') {
        const [head, second, third] = target.split(':');
        if (head === 'denomination' && second && CITABLE_RECORD_FIELDS.has(second)) {
          push('denominations', id, second, source);
        } else if (head === 'answer' && second && third) {
          const field = answerSourceField(third);
          if (field !== null) push('denomination_answers', `${id}|${second}`, field, source);
        }
      }
    }
  }
  return rows;
}

export function expectedTargets(phase, record, scope = 'all') {
  if (phase === 'question-content') {
    const expected = ['question:text'];
    const options = Array.isArray(record?.options) ? record.options : [];
    for (const option of options) {
      for (const field of ['answer_text', 'description', 'theological_label']) {
        expected.push(`option:${option.id}:${field}`);
      }
    }
    return expected;
  }
  if (phase === 'question-hidden') {
    return AXIS_KEYS.map((axis) => `axis:${axis}`);
  }
  if (phase === 'denomination-data') {
    const expected = [];
    if (scope === 'all' || scope === 'metadata') {
      for (const field of PROFILE_FIELDS) expected.push(`denomination:${field}`);
    }
    if (scope !== 'metadata') {
      for (const question of scopeQuestions(record?.questions, scope)) {
        for (const field of ANSWER_FIELDS) expected.push(`answer:${question.id}:${field}`);
      }
    }
    return expected;
  }
  return [];
}

/**
 * Checklist targets missing from a review, compared case-insensitively.
 * @param {string} phase Task phase.
 * @param {object} record Admin GET `record`.
 * @param {Array<{target: string}>} items Checklist items.
 * @param {string} [scope] Denomination scope.
 * @returns {string[]} Missing target names (empty when nothing is omitted).
 */
export function missingTargets(phase, record, items, scope = 'all') {
  const present = new Set((Array.isArray(items) ? items : []).map((item) => String(item.target).trim().toLowerCase()));
  return expectedTargets(phase, record, scope).filter((target) => !present.has(target.toLowerCase()));
}

/**
 * Group items by their target head (`option`, `hidden`, `denomination`, `answer`).
 * Exposed for tests and diagnostics.
 * @param {Item[]} items
 * @returns {Record<string, Item[]>}
 */
export function targetsByHead(items) {
  return groupBy(items);
}
