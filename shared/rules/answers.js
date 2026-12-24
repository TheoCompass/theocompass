import { preview } from './text.js';
const MAX_SPLIT_INPUT = 2000;
const SPLIT_SEPARATORS = ['', ', ', '; '];
export function splitMultiSelect(text, options) {
  if (text.length > MAX_SPLIT_INPUT || options.length === 0) return null;
  const ordered = [...options].sort((left, right) => right.length - left.length);
  const memo = new Map();
  const walk = (position) => {
    if (position === text.length) return [];
    if (memo.has(position)) return memo.get(position);
    memo.set(position, null);
    for (const option of ordered) {
      if (!text.startsWith(option, position)) continue;
      const end = position + option.length;
      for (const separator of SPLIT_SEPARATORS) {
        if (separator !== '' && !text.startsWith(separator, end)) continue;
        const rest = walk(end + separator.length);
        if (rest !== null) {
          const result = [option, ...rest];
          memo.set(position, result);
          return result;
        }
      }
    }
    return null;
  };
  const segments = walk(0);
  return segments !== null && segments.length > 1 ? segments : null;
}
export function matchesAnswerText(raw, options) {
  if (raw === '') return true;
  if (options.includes(raw)) return true;
  return splitMultiSelect(raw, options) !== null;
}
export function answerTextError(questionId, raw, options) {
  if (matchesAnswerText(raw, options)) return null;
  const detail =
    options.length === 0
      ? `no answer_options rows exist for question ${JSON.stringify(questionId)}`
      : `${JSON.stringify(questionId)} has ${options.length} answer options and none of them (nor a ", "-joined combination) matches`;
  return {
    rule: 'denomination_answer_text_matches_option',
    message: `answer ${preview(raw)} was not found: ${detail}`,
  };
}
export function selectedOptionIds(row, context = {}) {
  const options = Array.isArray(context) ? context : (context?.options ?? []);
  const known = new Set(options.map((option) => String(option.id)));
  const fromStored = (value) => {
    let parsed = value;
    if (typeof value === 'string') {
      const text = value.trim();
      if (text === '') return [];
      try {
        parsed = JSON.parse(text);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(parsed)) return [];
    const ids = [];
    for (const entry of parsed) {
      const id = String(entry);
      if (known.size > 0 && !known.has(id)) continue;
      if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  };
  const storedArray = fromStored(row?.answer_option_ids);
  if (storedArray.length > 0) return storedArray;
  const storedSingle = row?.answer_option_id;
  if (typeof storedSingle === 'string' && storedSingle !== '') {
    if (known.size === 0 || known.has(storedSingle)) return [storedSingle];
  }
  const raw = typeof row?.answer_text === 'string' ? row.answer_text.trim() : '';
  if (raw === '' || options.length === 0) return [];
  const idByText = new Map(
    options.map((option) => [String(option.answer_text).trim(), String(option.id)]),
  );
  const exact = idByText.get(raw);
  if (exact !== undefined) return [exact];
  const segments = splitMultiSelect(raw, [...idByText.keys()]);
  if (segments === null) return [];
  const ids = [];
  for (const segment of segments) {
    const id = idByText.get(segment);
    if (id !== undefined && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
export function selectedOptionText(ids, options) {
  const textById = new Map(options.map((option) => [String(option.id), option.answer_text]));
  const texts = [];
  for (const id of ids) {
    const text = textById.get(String(id));
    if (text !== undefined && !texts.includes(text)) texts.push(text);
  }
  return texts.join(', ');
}
