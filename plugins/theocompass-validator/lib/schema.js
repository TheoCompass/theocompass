/**
 * TheoCompass master-file schema knowledge: header normalization, dataset
 * detection, the stored axis columns, and the enumerated value sets that the
 * exports actually use.
 *
 * Everything here was read off the v2.0 master exports in `data/`; the values
 * are deliberately the observed labels rather than guesses, so a typo such as
 * `Salvation` (instead of `Salvation issue`) is reported.
 *
 * @module theocompass-validator/schema
 */

import {
  AXIS_KEYS,
  CERTAINTY_LABELS,
  TOLERANCE_LABELS,
} from '../../../shared/rules/labels.js';

/**
 * Certainty labels (blank = unanswered). The set is owned by
 * `shared/rules/labels.js`; these exports keep the plugin's public shape.
 */
export const CERTAINTY_VALUES = Object.freeze([...CERTAINTY_LABELS]);

/** Tolerance labels (blank = unanswered), same owner as the certainty set. */
export const TOLERANCE_VALUES = Object.freeze([...TOLERANCE_LABELS]);

/**
 * Aliases are plugin-local knowledge: the workbook's long-form header variants.
 * The canonical keys and their order come from `AXIS_KEYS`, so a key added
 * there appears here too (with no alias) instead of silently diverging.
 */
const AXIS_ALIASES = {
  Theol_Cons_Lib: ['theolconslib', 'theologicalconservativeliberal'],
  Social_Cons_Lib: ['socialconslib', 'socialconservativeliberal'],
  Counter_Pro_Modern: ['counterpromodern', 'counterpromodernity'],
  Super_Nat: ['supernat', 'supernaturalnatural'],
  Cult_Sep_Eng: ['cultsepeng', 'culturalsepeng', 'culturalseparationengagement'],
  Cleric_Egal: ['clericegal', 'clericalegal', 'clericalegalitarian'],
  Div_Hum_Agency: ['divhumagency', 'divinehumanagency'],
  Commun_Indiv: ['communindiv', 'communalindividual'],
  Liturg_Spont: ['liturgspont', 'liturgicalspontaneous'],
  Sacram_Funct: ['sacramfunct', 'sacramentalfunctional'],
  Literal_Crit: ['literalcrit', 'literalcritical'],
  Intellect_Exper: ['intellectexper', 'intellectualexperiential'],
};

/** Every stored per-answer axis, in workbook order. */
export const AXES = AXIS_KEYS.map((canonical) => ({
  canonical,
  aliases: AXIS_ALIASES[canonical] ?? [],
}));

/**
 * Optional per-answer score columns. The v2.0 exports store the twelve score
 * axes above; a derived family score is sometimes appended as a thirteenth
 * numeric column. It is validated when present but never required.
 */
export const OPTIONAL_AXES = [
  { canonical: 'Denom_Fam_Score', aliases: ['denomfamscore', 'denominationfamilyscore'] },
];

/** Columns that describe the denominational matrix rather than one answer. */
export const DENOMINATION_META = [
  'denominationid',
  'denominationname',
  'denominationfamily',
  'foundedyear',
  'foundedcentury',
  'regionorigin',
  'isactive',
  'estmembersglobal',
  'description',
  'majorproponents',
];

/**
 * Fold a header cell to its matching form: lower case, alphanumerics only.
 * @param {string} name Raw header text.
 * @returns {string} Normalized name.
 */
export function normalize(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const AXIS_BY_ALIAS = new Map();
for (const axis of [...AXES, ...OPTIONAL_AXES]) {
  for (const alias of axis.aliases) AXIS_BY_ALIAS.set(alias, axis.canonical);
  AXIS_BY_ALIAS.set(normalize(axis.canonical), axis.canonical);
}

/**
 * Resolve a header to a canonical axis name.
 * @param {string} name Header text.
 * @returns {string | undefined} Canonical axis name, if the header is an axis.
 */
export function axisOf(name) {
  return AXIS_BY_ALIAS.get(normalize(name));
}

/**
 * Dataset kinds the validator understands.
 * @typedef {'questions' | 'answer_matrix' | 'answer_options' | 'answer_scoring'
 *   | 'hidden_dimensions' | 'denominations' | 'families' | 'unknown'} DatasetKind
 */

/**
 * Classify a file from its header row.
 *
 * The Unified Answer Scoring Matrix carries both the answer options and the
 * scoring, so it is reported as `answer_matrix`; separate exports are still
 * recognized for rules that compare the two tables.
 *
 * @param {string[]} header Header cells.
 * @returns {DatasetKind} Detected kind.
 */
export function detectKind(header) {
  const names = new Set(header.map(normalize));
  const axes = header.filter((name) => axisOf(name) !== undefined).length;
  const has = (name) => names.has(name);

  if (has('denominationid') && has('denominationname')) return 'denominations';
  if (has('familyid') && has('familyname')) return 'families';
  if (has('answerid')) {
    if (axes > 0 && has('answer')) return 'answer_matrix';
    if (axes > 0) return 'answer_scoring';
    if (has('answer')) return 'answer_options';
  }
  if (has('category') && has('questionid') && axes > 0) return 'hidden_dimensions';
  if (has('questionid')) return 'questions';
  return 'unknown';
}

/**
 * Question-id prefixes of a denominations matrix, from its `QID_Answer` columns.
 *
 * @param {string[]} header Header cells.
 * @returns {string[]} Question ids in column order.
 */
export function denominationQuestionIds(header) {
  const ids = [];
  for (const cell of header) {
    const name = String(cell ?? '').trim();
    if (/_answer$/i.test(name)) {
      const prefix = name.slice(0, -'_answer'.length);
      if (prefix !== '' && !ids.includes(prefix)) ids.push(prefix);
    }
  }
  return ids;
}
