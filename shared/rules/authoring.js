import { checkQuestionContentState, stateFromQuestionContentItems } from './authoring-content.js';
import { checkHiddenItems } from './authoring-hidden.js';
import { checkDenominationItemFindings } from './authoring-denomination.js';
export {
  AUTHORING_LIMITS,
  TECHNICAL_TERMS,
  countWords,
  technicalTermHits,
} from './authoring-text.js';
export { checkQuestionContentState, stateFromQuestionContentItems } from './authoring-content.js';
export { checkHiddenState, checkHiddenItems } from './authoring-hidden.js';
export {
  foundedYearError,
  checkDenominationState,
  checkDenominationItems,
  checkDenominationItemFindings,
} from './authoring-denomination.js';
export {
  silenceKind,
  answerLabelCitationFindings,
  answerCitationFindings,
  answerCertaintyEvidenceFindings,
} from './authoring-citations.js';
export function checkAuthoringItems(phase, items) {
  if (phase === 'question-content') {
    return checkQuestionContentState(stateFromQuestionContentItems(items), { complete: false });
  }
  if (phase === 'question-hidden') return checkHiddenItems(items);
  if (phase === 'denomination-data') return checkDenominationItemFindings(items);
  return [];
}
