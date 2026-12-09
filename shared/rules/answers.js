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
