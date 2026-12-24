import { didYouMean } from './text.js';
export const CERTAINTY_LABELS = Object.freeze([
  'Certain',
  'Pretty Sure',
  'Leaning',
  'Not Sure',
]);
export const TOLERANCE_LABELS = Object.freeze([
  'Discerning',
  'Charitable',
  'Extremely Accepting',
  'Opposed',
  'Salvation issue',
]);
export const AXIS_KEYS = Object.freeze([
  'Theol_Cons_Lib',
  'Social_Cons_Lib',
  'Counter_Pro_Modern',
  'Super_Nat',
  'Cult_Sep_Eng',
  'Cleric_Egal',
  'Div_Hum_Agency',
  'Commun_Indiv',
  'Liturg_Spont',
  'Sacram_Funct',
  'Literal_Crit',
  'Intellect_Exper',
]);
export const ALLOWED_LABELS = Object.freeze({
  certainty: CERTAINTY_LABELS,
  tolerance: TOLERANCE_LABELS,
});
export function isActive(value) {
  const flag = String(value ?? '').trim().toLowerCase();
  return flag === 'true' || flag === '1' || flag === 'yes' || flag === 'y' || flag === 't';
}
export function judgementErrors(questionId, certainty, tolerance) {
  const certaintyValue = String(certainty ?? '').trim();
  const toleranceValue = String(tolerance ?? '').trim();
  if (certaintyValue === '' && toleranceValue === '') return [];
  const findings = [];
  if (certaintyValue === '') {
    findings.push({
      suffix: 'Certainty',
      rule: 'certainty_allowed',
      message: `certainty is empty while ${questionId} has a tolerance; use one of ${CERTAINTY_LABELS.join(', ')}`,
    });
  } else if (!CERTAINTY_LABELS.includes(certaintyValue)) {
    findings.push({
      suffix: 'Certainty',
      rule: 'certainty_allowed',
      message: `unknown certainty ${JSON.stringify(certaintyValue)}; allowed: ${CERTAINTY_LABELS.join(', ')}.${didYouMean(certaintyValue, CERTAINTY_LABELS)}`,
    });
  }
  if (toleranceValue === '') {
    findings.push({
      suffix: 'Tolerance',
      rule: 'tolerance_allowed',
      message: `tolerance is empty while ${questionId} has a certainty; use one of ${TOLERANCE_LABELS.join(', ')}`,
    });
  } else if (!TOLERANCE_LABELS.includes(toleranceValue)) {
    findings.push({
      suffix: 'Tolerance',
      rule: 'tolerance_allowed',
      message: `unknown tolerance ${JSON.stringify(toleranceValue)}; allowed: ${TOLERANCE_LABELS.join(', ')}.${didYouMean(toleranceValue, TOLERANCE_LABELS)}`,
    });
  }
  return findings;
}
