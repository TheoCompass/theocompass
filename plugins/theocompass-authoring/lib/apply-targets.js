import { AXIS_KEYS } from '../../../shared/rules/labels.js';
import { isCitableSource, sourceStrengthOf } from '../../../shared/rules/index.js';
import { ANSWER_FIELDS, PROFILE_FIELDS } from './apply-plans.js';
import { OPTION_FIELDS, isAnswerableQuestion, isNewOptionId, placeholderOptionIdsFromItems, scopeQuestions } from './mode.js';
const CITABLE_RECORD_FIELDS = new Set([
  'name',
  'family',
  'founded_year',
  'region_origin',
  'description',
  'est_members_global',
  'is_active',
]);
function answerSourceField(sub) {
  if (sub === 'answer_text' || sub === 'option_ids') return 'answer';
  return null;
}
export function sourceRowsFromItems(phase, id, items, optionIdMap = null) {
  const rows = [];
  const seen = new Set();
  const push = (table_name, row_id, field_name, raw) => {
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
          const resolved = isNewOptionId(optionId) ? optionIdMap?.get(optionId) : optionId;
          if (!resolved) continue;
          push('answer_options', resolved, field, source);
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
export function expectedTargets(phase, record, scope = 'all', items = []) {
  if (phase === 'question-content') {
    const expected = ['question:text'];
    const options = Array.isArray(record?.options) ? record.options : [];
    if (options.length === 0) {
      for (const placeholder of placeholderOptionIdsFromItems(items)) {
        for (const field of OPTION_FIELDS) expected.push(`option:${placeholder}:${field}`);
      }
      return expected;
    }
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
      const answered = new Set(
        (Array.isArray(record?.answers) ? record.answers : []).map((answer) => answer?.question_id).filter(Boolean),
      );
      for (const question of scopeQuestions(record?.questions, scope)) {
        if (!answered.has(question.id) && !isAnswerableQuestion(question)) continue;
        for (const field of ANSWER_FIELDS) expected.push(`answer:${question.id}:${field}`);
      }
    }
    return expected;
  }
  return [];
}
export function missingTargets(phase, record, items, scope = 'all') {
  const list = Array.isArray(items) ? items : [];
  const present = new Set(list.map((item) => String(item.target).trim().toLowerCase()));
  return expectedTargets(phase, record, scope, list).filter((target) => !present.has(target.toLowerCase()));
}
export function targetsByHead(items) {
  return groupBy(items);
}
