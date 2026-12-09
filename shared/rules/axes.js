/**
 * The axis-value rule: a cell is a number within 0-100, or the explicit `N/A`
 * sentinel.
 *
 * `N/A` is intentional, not junk: `scripts/generate_sql_seed.py` omits the
 * column (writes NULL) when the workbook says the axis does not apply to that
 * answer. Empty cells and anything non-numeric are still errors.
 *
 * @module @theocompass/rules/axes
 */

import { preview } from './text.js';

/** `N/A`, case-insensitive, is the master data's "axis not applicable" marker. */
export const AXIS_NOT_APPLICABLE = /^n\/a$/i;

/** Decimal number accepted by the exports (no thousands separators, no units). */
export const AXIS_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Rule check for one axis cell.
 * @param {string} canonical Canonical axis key.
 * @param {string} raw Raw cell value.
 * @returns {{rule: string, message: string} | null} Finding, or null when valid.
 */
export function axisValueError(canonical, raw) {
  const value = String(raw ?? '').trim();
  if (value === '') {
    return { rule: 'axis_numeric', message: `${canonical} is empty` };
  }
  if (AXIS_NOT_APPLICABLE.test(value)) return null;
  if (!AXIS_NUMBER.test(value)) {
    return {
      rule: 'axis_numeric',
      message: `${canonical} is not a number: ${preview(value, 24)}`,
    };
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    return {
      rule: 'axis_range',
      message: `${canonical} is ${JSON.stringify(value)}, outside the 0-100 range`,
    };
  }
  return null;
}
