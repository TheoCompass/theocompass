/**
 * Message helpers shared by every surface that reports a validation error.
 *
 * The error record is the contract the CSV validator, the Worker and the admin
 * form all render:
 *
 *   { row: number, column: string, rule: string, message: string }
 *
 * `row` is the 1-based line in a file (0 = file level) or, on the admin
 * surfaces, 1-based position in the submitted answer list.
 *
 * @module @theocompass/rules/text
 */

/**
 * Create an error record.
 * @param {number} row Row line (0 = file level).
 * @param {string} column Column header name ('' = not column specific).
 * @param {string} rule Rule id.
 * @param {string} message Human explanation.
 * @returns {{row: number, column: string, rule: string, message: string}} Error.
 */
export function fail(row, column, rule, message) {
  return { row, column, rule, message };
}

/**
 * Quote a value for a message, truncating long cells.
 * @param {string} value Raw value.
 * @param {number} [limit] Max characters.
 * @returns {string} Quoted preview.
 */
export function preview(value, limit = 80) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return JSON.stringify(text.length > limit ? `${text.slice(0, limit)}...` : text);
}

/**
 * Case-insensitive hint for a value close to an allowed label.
 * @param {string} value Unknown value.
 * @param {string[]} allowed Allowed labels.
 * @returns {string} Hint fragment (empty when nothing is close).
 */
export function didYouMean(value, allowed) {
  const lower = String(value ?? '').toLowerCase();
  /** @type {{label: string, score: number} | null} */
  let best = null;
  for (const label of allowed) {
    const target = label.toLowerCase();
    const score =
      target === lower
        ? 0
        : lower.length >= 4 && (target.startsWith(lower) || lower.startsWith(target))
          ? 1
          : editDistance(lower, target) <= 2
            ? 2
            : Infinity;
    if (score < (best?.score ?? Infinity)) best = { label, score };
  }
  return best === null ? '' : ` Did you mean ${JSON.stringify(best.label)}?`;
}

/**
 * Levenshtein distance for short label comparisons.
 * @param {string} left First string.
 * @param {string} right Second string.
 * @returns {number} Edit distance.
 */
export function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}
