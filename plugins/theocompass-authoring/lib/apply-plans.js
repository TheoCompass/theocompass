import { ALLOWED_LABELS, AXIS_KEYS } from '../../../shared/rules/labels.js';
import { selectedOptionText } from '../../../shared/rules/index.js';
import { silenceKind } from '../../../shared/rules/authoring.js';
import { isNewOptionId, optionPlaceholderOrder, scopeQuestions } from './mode.js';
const HIDDEN_NA = 'N/A';
const reject = (errors, key, message) => errors.push({ key, message });
function questionPath(id) {
  return `/api/admin/questions/${encodeURIComponent(id)}`;
}
function denominationPath(id) {
  return `/api/admin/denominations/${encodeURIComponent(id)}`;
}
function groupBy(items) {
  const groups = {};
  for (const item of items) {
    const head = item.target.split(':')[0];
    (groups[head] ??= []).push(item);
  }
  return groups;
}
export function planQuestionContent(id, record, items) {
  const errors = [];
  const existing = Array.isArray(record?.options) ? record.options : [];
  const generating = existing.length === 0;
  const applied = [];
  let fullText = null;
  const allowedFields = ['answer_text', 'description', 'theological_label'];
  if (generating) {
    const generated = new Map();
    const touched = new Set();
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
      if (!isNewOptionId(optionId)) {
        errors.push({
          key: item.key,
          message: `option ${optionId} is not on question ${id}; a new question with no options yet addresses generated options as option:new1..newN:<field>.`,
        });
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
      if (!generated.has(optionId)) generated.set(optionId, { id: optionId, answer_text: '', description: '', theological_label: '' });
      generated.get(optionId)[field] = value;
      touched.add(optionId);
      applied.push(item);
    }
    if (errors.length > 0) return { ok: false, errors };
    const ids = [...generated.keys()].sort((a, b) => optionPlaceholderOrder(a) - optionPlaceholderOrder(b));
    if (ids.length < 2) {
      return {
        ok: false,
        errors: [{ key: '', message: `a question needs at least 2 options; got ${ids.length} generated option(s).` }],
      };
    }
    for (const optionId of ids) {
      const option = generated.get(optionId);
      for (const field of allowedFields) {
        if (!touched.has(optionId) || option[field] === undefined || (field !== 'description' && option[field] === '')) {
          return { ok: false, errors: [{ key: '', message: `generated option ${optionId} is missing a value for ${field}.` }] };
        }
      }
    }
    const options = ids.map((optionId) => {
      const option = generated.get(optionId);
      return { id: '', answer_text: option.answer_text, description: option.description, theological_label: option.theological_label };
    });
    const body = fullText === null ? { options } : { full_text: fullText, options };
    return { ok: true, method: 'PATCH', path: questionPath(id), body, applied, generatedOptionIds: ids };
  }
  const options = existing.map((option) => ({
    id: option.id,
    answer_text: option.answer_text ?? '',
    theological_label: option.theological_label ?? '',
    description: option.description ?? '',
  }));
  const byId = new Map(options.map((option) => [option.id, option]));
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
export function planQuestionHidden(id, record, items) {
  const errors = [];
  const current = record?.hidden_dimensions ?? null;
  const hasHiddenRow = current !== null && typeof current === 'object';
  const axes = {};
  for (const axis of AXIS_KEYS) {
    const value = hasHiddenRow ? current[axis] : null;
    axes[axis] = value === null || value === undefined ? HIDDEN_NA : value;
  }
  const canonical = new Map(AXIS_KEYS.map((axis) => [axis.toLowerCase(), axis]));
  const optionIds = (Array.isArray(record?.options) ? record.options : []).map((option) => option.id);
  const options = {};
  for (const option of Array.isArray(record?.options) ? record.options : []) {
    options[option.id] = {};
    for (const axis of AXIS_KEYS) {
      const value = hasHiddenRow && option?.scoring && typeof option.scoring === 'object' ? option.scoring[axis] : null;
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
  const requests = [];
  requests.push({ method: 'PATCH', path: `${questionPath(id)}/scoring`, body: { options }, applied });
  requests.push({ method: 'PATCH', path: `${questionPath(id)}/hidden`, body: { axes }, applied });
  return { ok: true, requests, applied };
}
export { scopeQuestions };
export const PROFILE_FIELDS = ['name', 'family', 'founded_year', 'region_origin', 'description', 'est_members_global', 'is_active'];
export const ANSWER_FIELDS = ['answer_text', 'certainty', 'tolerance', 'option_ids'];
export function planDenomination(id, data, items) {
  const errors = [];
  const body = {};
  const applied = [];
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
  const touched = new Map();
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
      reject(errors, item.key, `${field} for ${qid} carries sources; certainty and tolerance are judgments about the answer and are not cited separately. Attach sources to answer:${qid}:answer_text or answer:${qid}:option_ids instead.`);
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
  for (const [qid, fields] of touched) {
    if (fields.includes('answer_text') && fields.includes('option_ids')) {
      const answer = answers.get(qid);
      const blank = answer.answer_text === '' && answer.option_ids.length === 0;
      if (blank) {
      } else if (answer.answer_text !== '' && answer.option_ids.length === 0) {
        reject(errors, '', `question ${qid} clears option_ids but keeps its answer text; approve answer_text: "" in the same batch to record a silence, or keep matching option_ids.`);
        continue;
      } else {
        const question = questions.get(qid);
        const derived = selectedOptionText(
          answer.option_ids,
          (question.options ?? []).map((option) => ({ id: option.id, answer_text: option.answer_text ?? '' })),
        );
        if (derived === '' || derived !== answer.answer_text) {
          reject(errors, '', `question ${qid} approves both answer_text and option_ids, but the text does not match the selected options; pick one representation or make them agree.`);
        }
        continue;
      }
    } else if (fields.includes('option_ids')) {
      const answer = answers.get(qid);
      if (answer.answer_text !== '' && answer.option_ids.length === 0) {
        reject(errors, '', `question ${qid} clears option_ids but keeps its answer text; approve answer_text: "" in the same batch to record a silence, or keep matching option_ids.`);
        continue;
      }
    }
    const answer = answers.get(qid);
    if (answer && answer.answer_text === '' && answer.option_ids.length === 0) {
      if (silenceKind(answer.certainty, answer.tolerance) === null) {
        reject(errors, '', `question ${qid} would end up with an empty answer; add option_ids or answer_text, or set the labels to a silence pair (Not Sure + Discerning, or Certain + Opposed).`);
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
