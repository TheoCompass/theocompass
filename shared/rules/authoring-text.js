export const AUTHORING_LIMITS = Object.freeze({
  answerTextMaxWords: 15,
  answerTextPreferredMaxWords: 10,
  descriptionMaxWords: 35,
  descriptionPreferredMaxWords: 30,
  labelMaxWords: 4,
  regionMaxWords: 4,
  optionMinCount: 2,
});
export const TECHNICAL_TERMS = Object.freeze([
  'sacrament',
  'sacramental',
  'trinity',
  'trinitarian',
  'exegesis',
  'exegetical',
  'hermeneutic',
  'hermeneutics',
  'hermeneutical',
  'eschatology',
  'eschatological',
  'eschatologically',
  'soteriology',
  'soteriological',
  'christology',
  'christological',
  'ecclesiology',
  'ecclesiological',
  'pneumatology',
  'pneumatological',
  'substitutionary',
  'penal substitution',
  'transubstantiation',
  'consubstantiation',
  'panentheism',
  'theosis',
  'deification',
  'filioque',
  'inerrancy',
  'infallibility',
  'hypostatic',
  'homoousios',
  'kenosis',
  'kenotic',
  'monergism',
  'synergism',
  'arminianism',
  'calvinism',
  'scholasticism',
  'parousia',
  'imputation',
  'imputed',
  'pedobaptism',
  'paedobaptism',
  'sola scriptura',
  'sola fide',
  'apophatic',
  'kataphatic',
  'perichoresis',
  'anamnesis',
  'epiclesis',
  'premillennialism',
  'amillennialism',
  'postmillennialism',
  'dispensationalism',
  'cessationism',
  'continuationism',
  'magisterium',
  'perspicuity',
  'conciliar',
  'apostolicity',
  'catholicity',
  'theologoumenon',
  'theologumenon',
  'dogmatics',
  'regulative principle',
]);
export function finding(rule, target, severity, message) {
  return { rule, target, severity, message };
}
export function countWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}
function plainForm(text) {
  return ` ${String(text ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z]+/g, ' ').trim()} `;
}
export function technicalTermHits(text) {
  const haystack = plainForm(text);
  const hits = [];
  for (const term of TECHNICAL_TERMS) {
    const needle = plainForm(term);
    if (haystack.includes(needle) || haystack.includes(`${needle.trim()}s `) || haystack.includes(`${needle.trim()}es `)) {
      hits.push(term);
    }
  }
  return hits;
}
export function textFindings(out, target, raw, kind, label) {
  const text = String(raw ?? '');
  const words = countWords(text);
  if (kind === 'label') {
    if (words > AUTHORING_LIMITS.labelMaxWords) {
      out.push(
        finding(
          'authoring_label_length',
          target,
          'error',
          `${label} is ${words} words; the cap is ${AUTHORING_LIMITS.labelMaxWords} (1–2 preferred).`,
        ),
      );
    }
    return;
  }
  const max = kind === 'answer_text' ? AUTHORING_LIMITS.answerTextMaxWords : AUTHORING_LIMITS.descriptionMaxWords;
  const preferred =
    kind === 'answer_text' ? AUTHORING_LIMITS.answerTextPreferredMaxWords : AUTHORING_LIMITS.descriptionPreferredMaxWords;
  const lengthRule = kind === 'answer_text' ? 'authoring_answer_text_length' : 'authoring_description_length';
  if (words > max) {
    out.push(finding(lengthRule, target, 'error', `${label} is ${words} words; the cap is ${max}.`));
  } else if (words > preferred) {
    out.push(
      finding(
        lengthRule,
        target,
        'warn',
        `${label} is ${words} words; under ${preferred} is preferred — trim unless the extra words add essential information or accuracy.`,
      ),
    );
  }
  for (const term of technicalTermHits(text)) {
    out.push(
      finding(
        'authoring_technical_word',
        target,
        'error',
        `${label} contains the technical word "${term}" — rephrase in plain language (technical words belong in the label only).`,
      ),
    );
  }
}
