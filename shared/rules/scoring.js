import { AXIS_NOT_APPLICABLE } from './axes.js';
import { AXIS_KEYS } from './labels.js';
import { fail, preview } from './text.js';
export { AXIS_KEYS } from './labels.js';
export const AXIS_NA_SENTINEL = 'N/A';
export const AXIS_DISPLAY_NAMES = Object.freeze({
  theol_cons_lib: 'Theology: Progressive \u2194 Orthodox',
  social_cons_lib: 'Society: Liberal \u2194 Conservative',
  counter_pro_modern: 'Culture: Accommodating \u2194 Counter-Cultural',
  super_nat: 'Worldview: Naturalistic \u2194 Supernatural',
  cult_sep_eng: 'Politics: Engaged \u2194 Separatist',
  cleric_egal: 'Polity: Congregational \u2194 Hierarchical',
  div_hum_agency: 'Salvation: Human Agency \u2194 Divine Sovereignty',
  commun_indiv: 'Focus: Individualist \u2194 Communitarian',
  liturg_spont: 'Worship: Spontaneous \u2194 Liturgical',
  sacram_funct: 'Sacraments: Symbolic \u2194 Sacramental',
  literal_crit: 'Scripture: Critical \u2194 Literal',
  intellect_exper: 'Practice: Experiential \u2194 Intellectual',
});
export const AXIS_OPTIONS = Object.freeze([
  { key: 'theol_cons_lib_avg', label: 'Theology: Progressive \u2194 Orthodox', minLabel: 'Progressive', maxLabel: 'Orthodox' },
  { key: 'social_cons_lib_avg', label: 'Society: Liberal \u2194 Conservative', minLabel: 'Liberal', maxLabel: 'Conservative' },
  { key: 'counter_pro_modern_avg', label: 'Culture: Accommodating \u2194 Counter-Cultural', minLabel: 'Accommodating', maxLabel: 'Counter-Cultural' },
  { key: 'super_nat_avg', label: 'Worldview: Naturalistic \u2194 Supernatural', minLabel: 'Naturalistic', maxLabel: 'Supernatural' },
  { key: 'cult_sep_eng_avg', label: 'Politics: Engaged \u2194 Separatist', minLabel: 'Engaged', maxLabel: 'Separatist' },
  { key: 'cleric_egal_avg', label: 'Polity: Congregational \u2194 Hierarchical', minLabel: 'Congregational', maxLabel: 'Hierarchical' },
  { key: 'div_hum_agency_avg', label: 'Salvation: Human Agency \u2194 Divine Sovereignty', minLabel: 'Human Agency', maxLabel: 'Sovereignty' },
  { key: 'commun_indiv_avg', label: 'Focus: Individualist \u2194 Communitarian', minLabel: 'Individualist', maxLabel: 'Communitarian' },
  { key: 'liturg_spont_avg', label: 'Worship: Spontaneous \u2194 Liturgical', minLabel: 'Spontaneous', maxLabel: 'Liturgical' },
  { key: 'sacram_funct_avg', label: 'Sacraments: Symbolic \u2194 Sacramental', minLabel: 'Symbolic', maxLabel: 'Sacramental' },
  { key: 'literal_crit_avg', label: 'Scripture: Critical \u2194 Literal', minLabel: 'Critical', maxLabel: 'Literal' },
  { key: 'intellect_exper_avg', label: 'Practice: Experiential \u2194 Intellectual', minLabel: 'Experiential', maxLabel: 'Intellectual' },
]);
export const AXIS_ROWS = Object.freeze(
  AXIS_KEYS.map((canonical) => {
    const key = canonical.toLowerCase();
    const option = AXIS_OPTIONS.find((entry) => entry.key === `${key}_avg`);
    return {
      canonical,
      key,
      label: AXIS_DISPLAY_NAMES[key],
      minLabel: option?.minLabel ?? '',
      maxLabel: option?.maxLabel ?? '',
    };
  }),
);
export function isAxisNA(value) {
  if (value === null) return true;
  if (value === undefined) return false;
  return AXIS_NOT_APPLICABLE.test(String(value).trim());
}
export const SCORING_MODES = Object.freeze(['answer', 'hidden']);
export function validateScoring(record, context) {
  const mode = context?.mode;
  const row = Number.isInteger(context?.row) && context?.row > 0 ? context.row : 1;
  const errors = [];
  const warnings = [];
  if (mode !== 'answer' && mode !== 'hidden') {
    errors.push(
      fail(row, 'mode', 'scoring_mode', `unknown scoring mode ${preview(mode, 24)}; use "answer" or "hidden"`),
    );
    return { ok: false, errors, warnings };
  }
  const id = mode === 'answer' ? record?.answer_id : record?.question_id;
  if (typeof id !== 'string' || id.trim() === '') {
    errors.push(
      fail(
        row,
        mode === 'answer' ? 'answer_id' : 'question_id',
        'scoring_target',
        mode === 'answer'
          ? 'the answer id is empty'
          : 'the question id is empty',
      ),
    );
  }
  const axes = record?.axes;
  if (axes === null || typeof axes !== 'object' || Array.isArray(axes)) {
    errors.push(fail(row, 'axes', 'scoring_shape', 'axes must be an object with all 12 axis keys'));
    return { ok: false, errors, warnings };
  }
  const unknown = Object.keys(axes).filter((key) => !AXIS_KEYS.some((axis) => axis.toLowerCase() === key.toLowerCase()));
  for (const key of unknown) {
    errors.push(fail(row, key, 'scoring_axis_unknown', `${preview(key, 40)} is not one of the twelve axis keys`));
  }
  const provided = new Map(Object.keys(axes).map((name) => [name.toLowerCase(), axes[name]]));
  let values = 0;
  for (const canonical of AXIS_KEYS) {
    const key = canonical.toLowerCase();
    const value = provided.get(key);
    if (!provided.has(key)) {
      errors.push(fail(row, key, 'axis_numeric', `${canonical} is empty`));
      continue;
    }
    if (isAxisNA(value)) {
      values += 1;
      continue;
    }
    const text = String(value).trim();
    const number = Number(text);
    if (text === '' || !Number.isFinite(number)) {
      errors.push(
        fail(row, key, 'axis_numeric', `${canonical} is not a number: ${preview(text, 24)}`),
      );
      continue;
    }
    if (number < 0 || number > 100) {
      errors.push(
        fail(row, key, 'axis_range', `${canonical} is ${JSON.stringify(text)}, outside the 0-100 range`),
      );
      continue;
    }
    values += 1;
  }
  return { ok: errors.length === 0, errors, warnings };
}
export function scoringVector(row) {
  const source = row !== null && typeof row === 'object' ? row : {};
  const keys = Object.keys(source);
  const values = {};
  for (const canonical of AXIS_KEYS) {
    const key = keys.find((name) => name.toLowerCase() === canonical.toLowerCase());
    const raw = key === undefined ? null : source[key];
    values[canonical] = isAxisNA(raw) ? null : Number(raw);
  }
  return values;
}
