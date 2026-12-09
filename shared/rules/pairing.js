/**
 * The pairing rule: every `answer_options.id` has exactly one
 * `answer_scoring.answer_id` row, and every scoring row has an option.
 *
 * The CSV validator checks this across two exports; the admin save handler
 * checks it against the rows it is about to write. Both report the same rule id
 * and the same wording, so a message the author sees in the form is the message
 * the export validator would print for the same data.
 *
 * @module @theocompass/rules/pairing
 */

/**
 * Rule `answer_option_scoring_pairing` for one option.
 * @param {string} optionId `answer_options.id`.
 * @param {boolean} hasScoringRow Whether an `answer_scoring` row exists.
 * @returns {{rule: string, message: string} | null} Finding, or null when paired.
 */
export function answerScoringPairingError(optionId, hasScoringRow) {
  if (hasScoringRow) return null;
  return {
    rule: 'answer_option_scoring_pairing',
    message: `answer_options id ${JSON.stringify(optionId)} has no answer_scoring row`,
  };
}

/**
 * Rule `answer_option_scoring_pairing` for one scoring row.
 * @param {string} scoringId `answer_scoring.answer_id`.
 * @param {boolean} hasOptionRow Whether an `answer_options` row exists.
 * @returns {{rule: string, message: string} | null} Finding, or null when paired.
 */
export function answerOptionsPairingError(scoringId, hasOptionRow) {
  if (hasOptionRow) return null;
  return {
    rule: 'answer_option_scoring_pairing',
    message: `answer_scoring answer_id ${JSON.stringify(scoringId)} has no answer_options row`,
  };
}
