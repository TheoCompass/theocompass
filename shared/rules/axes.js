import { preview } from './text.js';
export const AXIS_NOT_APPLICABLE = /^n\/a$/i;
export const AXIS_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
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
