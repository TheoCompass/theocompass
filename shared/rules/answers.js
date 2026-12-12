/**
 * The answer-text matcher.
 *
 * A selected answer is stored as the option's text (`denomination_answers` and
 * `denomination_selected_options` both key on `answer_text`), so the rule is
 * exact: the whole cell must equal one `answer_options.answer_text`, or be a
 * `", "`-joined selection of several of them.
 *
 * Splitting on commas blindly is wrong because answer texts contain commas
 * ("Baptism, Communion" may itself be one option). The splitter therefore walks
 * the cell using the question's own option list, longest option first.
 *
 * @module @theocompass/rules/answers
 */

import { preview } from './text.js';

/** Longest answer cell the multi-select splitter will examine. */
const MAX_SPLIT_INPUT = 2000;

/** Separators the exports have used between multi-select answers. */
const SPLIT_SEPARATORS = ['', ', ', '; '];

/**
 * Split a multi-select answer cell into known answer texts.
 *
 * @param {string} text Cell text.
 * @param {string[]} options Option texts for that question.
 * @returns {string[] | null} Segments, or `null` when the cell is not a
 *   concatenation of known options.
 */
export function splitMultiSelect(text, options) {
  if (text.length > MAX_SPLIT_INPUT || options.length === 0) return null;
  const ordered = [...options].sort((left, right) => right.length - left.length);
  /** @type {Map<number, string[] | null>} */
  const memo = new Map();

  /**
   * @param {number} position Offset in the cell.
   * @returns {string[] | null} Remaining segments.
   */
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

/**
 * Whether a cell selects one or more known options.
 * @param {string} raw Cell text (trimmed by the caller if it came from a table).
 * @param {string[]} options Known option texts for the question.
 * @returns {boolean} True for a blank cell, an exact option, or a joined
 *   combination of options.
 */
export function matchesAnswerText(raw, options) {
  if (raw === '') return true;
  if (options.includes(raw)) return true;
  return splitMultiSelect(raw, options) !== null;
}

/**
 * Rule `denomination_answer_text_matches_option` for one cell.
 * @param {string} questionId Question the cell belongs to.
 * @param {string} raw Raw answer text.
 * @param {string[]} options Known option texts for that question.
 * @returns {{rule: string, message: string} | null} Finding, or null when it matches.
 */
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

/**
 * Read the selected option ids for one stored answer row.
 *
 * `denomination_selected_options` keeps a denormalised `answer_text` display
 * column alongside the normalized reference. The ids win when present; legacy
 * rows that predate the reference fall back to the shared text matcher so the
 * editor, the matrix, intake and the export all resolve the same way.
 *
 * @param {{answer_option_id?: string | null, answer_option_ids?: string | string[] | null, answer_text?: string | null}} row
 *   Stored selection row (or a payload shaped like one).
 * @param {{options?: Array<{id: string, answer_text: string}>} | Array<{id: string, answer_text: string}>} [context]
 *   That question's options — either `{ options }` or the array itself.
 * @returns {string[]} Option ids in stored order; empty when nothing resolves.
 */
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

/**
 * Join selected option ids back into the denormalised display text.
 * @param {string[]} ids Option ids.
 * @param {Array<{id: string, answer_text: string}>} options That question's options.
 * @returns {string} `", "`-joined texts for the ids that exist; empty when none do.
 */
export function selectedOptionText(ids, options) {
  const textById = new Map(options.map((option) => [String(option.id), option.answer_text]));
  const texts = [];
  for (const id of ids) {
    const text = textById.get(String(id));
    if (text !== undefined && !texts.includes(text)) texts.push(text);
  }
  return texts.join(', ');
}
