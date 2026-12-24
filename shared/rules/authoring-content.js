import {
  AUTHORING_LIMITS,
  finding,
  technicalTermHits,
  textFindings,
} from './authoring-text.js';
export function checkQuestionContentState(state, { complete = true } = {}) {
  const out = [];
  const options = Array.isArray(state?.options) ? state.options : [];
  if (complete && options.length < AUTHORING_LIMITS.optionMinCount) {
    out.push(
      finding(
        'authoring_option_count',
        'options',
        'error',
        `question has ${options.length} option(s); at least ${AUTHORING_LIMITS.optionMinCount} are required.`,
      ),
    );
  }
  for (const term of technicalTermHits(state?.full_text)) {
    out.push(
      finding(
        'authoring_technical_word',
        'question:text',
        'error',
        `question wording contains the technical word "${term}" — rephrase in plain language.`,
      ),
    );
  }
  for (const option of options) {
    const id = String(option?.id ?? '');
    textFindings(out, `option:${id}:answer_text`, option?.answer_text, 'answer_text', `answer text (${id})`);
    textFindings(out, `option:${id}:description`, option?.description, 'description', `description (${id})`);
    textFindings(out, `option:${id}:theological_label`, option?.theological_label, 'label', `label (${id})`);
  }
  return out;
}
export function stateFromQuestionContentItems(items) {
  const optionMap = new Map();
  let fullText = '';
  const fields = ['answer_text', 'description', 'theological_label'];
  for (const item of Array.isArray(items) ? items : []) {
    const target = String(item?.target ?? '');
    if (target === 'question:text') {
      fullText = typeof item.value === 'string' ? item.value : '';
      continue;
    }
    const parts = target.split(':');
    if (parts[0] !== 'option' || parts.length !== 3 || !fields.includes(parts[2])) continue;
    if (!optionMap.has(parts[1])) {
      optionMap.set(parts[1], { id: parts[1], answer_text: '', description: '', theological_label: '' });
    }
    optionMap.get(parts[1])[parts[2]] = typeof item.value === 'string' ? item.value : '';
  }
  return { full_text: fullText, options: [...optionMap.values()] };
}
