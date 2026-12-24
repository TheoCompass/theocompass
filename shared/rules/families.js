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
