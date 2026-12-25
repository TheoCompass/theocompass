/**
 * Display calibration for final match percentages.
 *
 * The raw 0–100 alignment score puts pure random answers around the low 70s.
 * A monotonic power curve preserves every rank order and the 0/100 endpoints
 * while mapping that noise reference toward 50%. Internal axis coordinates,
 * certainty/tolerance scores, and question distances are not calibrated.
 */
export const SCORE_CALIBRATION_EXPONENT = 2.1;

export function calibrateMatchPercentage(rawPct) {
  const clamped = Math.min(100, Math.max(0, rawPct));
  return 100 * Math.pow(clamped / 100, SCORE_CALIBRATION_EXPONENT);
}
