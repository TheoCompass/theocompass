/**
 * The family lookup rule.
 *
 * A denomination's family must be one of `denomination_families.family_name`.
 * A value that differs only in letter case is reported as such, because the
 * usual cause is a hand-typed row rather than a missing family.
 *
 * @module @theocompass/rules/families
 */

/**
 * Rule `denomination_family_known` for one family value.
 * @param {string} family Family value (trimmed by the caller when it comes from
 *   a table).
 * @param {Set<string> | null} knownFamilies Known family names; `null` skips the
 *   lookup because the reference table was absent.
 * @returns {{rule: string, message: string} | null} Finding, or null when the
 *   family is empty-and-skipped, unknown-but-unchecked, or known.
 */
export function familyError(family, knownFamilies) {
  const value = String(family ?? '').trim();
  if (value === '') {
    return { rule: 'denomination_family_known', message: 'family is empty' };
  }
  if (knownFamilies === null) return null;
  if (knownFamilies.has(value)) return null;
  const lowered = new Set([...knownFamilies].map((name) => name.toLowerCase()));
  const caseOnly = lowered.has(value.toLowerCase())
    ? ' It matches a known family apart from letter case.'
    : '';
  return {
    rule: 'denomination_family_known',
    message: `family ${JSON.stringify(value)} is not a denomination_families.family_name.${caseOnly}`,
  };
}
