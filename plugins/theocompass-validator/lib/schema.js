import {
  AXIS_KEYS,
  CERTAINTY_LABELS,
  TOLERANCE_LABELS,
} from '../../../shared/rules/labels.js';
export const CERTAINTY_VALUES = Object.freeze([...CERTAINTY_LABELS]);
export const TOLERANCE_VALUES = Object.freeze([...TOLERANCE_LABELS]);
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
export const AXES = AXIS_KEYS.map((canonical) => ({
  canonical,
  aliases: AXIS_ALIASES[canonical] ?? [],
}));
export const OPTIONAL_AXES = [
  { canonical: 'Denom_Fam_Score', aliases: ['denomfamscore', 'denominationfamilyscore'] },
];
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
export function axisOf(name) {
  return AXIS_BY_ALIAS.get(normalize(name));
}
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
