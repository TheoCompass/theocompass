export function answerScoringPairingError(optionId, hasScoringRow) {
  if (hasScoringRow) return null;
  return {
    rule: 'answer_option_scoring_pairing',
    message: `answer_options id ${JSON.stringify(optionId)} has no answer_scoring row`,
  };
}
export function answerOptionsPairingError(scoringId, hasOptionRow) {
  if (hasOptionRow) return null;
  return {
    rule: 'answer_option_scoring_pairing',
    message: `answer_scoring answer_id ${JSON.stringify(scoringId)} has no answer_options row`,
  };
}
