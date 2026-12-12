/**
 * The ten quiz categories, in one place.
 *
 * The quiz, the results dashboard and the admin matrices all group by
 * `category_code`; the public explorer is the first consumer that needed the
 * human label on the worker side, so the map lives here instead of in a fourth
 * copy. The code is the only key that ever travels over the wire.
 *
 * @module @theocompass/rules/categories
 */

/** @type {Record<string, string>} */
export const CATEGORY_LABELS = {
  GOD: "The Nature of God, Christ, & the Holy Spirit",
  CHR: "The Church: Its Nature and Structure",
  SCR: "Scripture and Authority",
  SAL: "Humanity, Sin, and Salvation",
  SAC: "Sacraments and Rites",
  WOR: "Worship and Spiritual Life",
  ESC: "The Last Things (Eschatology)",
  ETH: "Christian Ethics and Life in the World",
  MET: "Overarching Theological Approaches",
  GEN: "General",
};

/**
 * @param {string} code
 * @returns {string}
 */
export function categoryLabel(code) {
  return CATEGORY_LABELS[code] ?? (code === "" ? "Other" : code);
}
