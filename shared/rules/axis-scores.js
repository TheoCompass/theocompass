/**
 * Axis aggregation arithmetic — the 13th (Tolerance) and 14th (Certainty) axis.
 *
 * One copy of the formula, imported by both consumers:
 *   - scripts/build_precomputed.js      (Node, writes denomination_mode_summary.csv)
 *   - theocompass-api/src/axis-scores.ts (Worker, serves /api/calculate)
 *
 * Both axes are weighted means over affirmed answers, and the WEIGHTS are owned
 * here, not by the callers:
 *   - Tolerance: w = (1 + C) * (1 + |T - 2|^1.5), rescaled by x25.
 *   - Certainty: the same mirror shape adjusted to the 0-3 scale —
 *     w = (1 + T) * (1 + |C - 1.5|^1.5), rescaled by x(100/3).
 * A severity term keeps extreme stances (T=0 dogmatic, T=4 radically accepting;
 * C=0 not sure, C=3 certain) from washing out in the 30-question average, and
 * the other slider amplifies the answer's importance.
 *
 * Callers still own what a BLANK cell means, because the two sides infer
 * missing data differently: the precompute engine reads an omitted slider as
 * apathetic silence (C = 0, T = 2) while the Worker defaults it to the neutral
 * midpoint (2). See F6 in docs/audits/2026-12-12-deterministic-foundations.md.
 *
 * Rounding is a presentation choice, applied by each consumer:
 *   - `score` is rounded to 3 decimals here, because the CSV keeps that
 *     resolution and ranking ties depend on it;
 *   - `mean` is the unrounded value, so the Worker can apply its own
 *     one-decimal API boundary without double rounding.
 */

/**
 * T_amp_side(T): importance multiplier for one side of a pairwise comparison.
 *
 * Methodology v2.0 III.2 defines it as `0.5 + (4 - T) * (2.5 / 4)` -- a 0.625
 * slope: a dogmatic side (T = 0) counts 3.0, a neutral one (T = 2) 1.75, a
 * radically accepting one (T = 4) 0.5. The calibration engine and the Worker
 * must use this same curve (F17 -- they used to differ at 0.4 vs 0.625).
 *
 * @param {unknown} tolerance
 */
export function toleranceImportance(tolerance) {
  const tVal = Number(tolerance);
  if (!Number.isFinite(tVal)) return 1.75;
  return 0.5 + ((4 - tVal) * 2.5) / 4;
}

/**
 * C_amp(C): importance multiplier for one side of a certainty comparison --
 * `1 + C/3`, so a certain (C = 3) side counts twice a leaning (C = 0) one.
 * Exported so the calibration engine and the Worker stop carrying their own
 * copy (F17).
 *
 * @param {unknown} certainty
 */
export function certaintyImportance(certainty) {
  const cVal = Number(certainty);
  if (!Number.isFinite(cVal)) return 1;
  return 1 + cVal / 3;
}

export const AXIS_FALLBACK = 50;

const SCALE = 1000;

function round3(value) {
  return Math.round(value * SCALE) / SCALE;
}

function result(weightedSum, totalWeight, count, scale) {
  const mean = totalWeight > 0 ? (weightedSum / totalWeight) * scale : AXIS_FALLBACK;
  return { score: round3(mean), mean, weightedSum, totalWeight, count };
}

/**
 * Certainty axis: affirmed-only weighted mean of the 0-3 slider values, mapped
 * to 0-100 via x(100/3). Mirrors tolerance exactly, adjusted to the 0-3 scale:
 * severity is measured from the midpoint 1.5 and the weight is amplified by the
 * answer's tolerance. A profile that answers "Certain" everywhere scores 100
 * regardless of the other slider — semantically correct, not a tie-break bug.
 *
 * @param {{certainty?: unknown, tolerance?: unknown, isSilence?: boolean}[]} samples
 */
export function certaintyScore(samples) {
  let weightedSum = 0;
  let totalWeight = 0;
  let count = 0;

  for (const sample of samples ?? []) {
    // Affirmed answers only — silence makes no epistemic claim.
    if (!sample || sample.isSilence) continue;

    const cVal = Number(sample.certainty);
    const tVal = Number(sample.tolerance);
    if (!Number.isFinite(cVal) || !Number.isFinite(tVal)) continue;

    const severityMultiplier = 1 + Math.pow(Math.abs(cVal - 1.5), 1.5);
    const wVal = (1 + tVal) * severityMultiplier;
    if (!Number.isFinite(wVal) || wVal <= 0) continue;

    weightedSum += cVal * wVal;
    totalWeight += wVal;
    count += 1;
  }

  return result(weightedSum, totalWeight, count, 100 / 3);
}

/**
 * Tolerance axis: affirmed-only weighted mean of the 0-4 slider values on
 * 0-100. The weight scales up exponentially as T moves away from neutral (2),
 * and is amplified by the answer's certainty.
 *
 * @param {{certainty?: unknown, tolerance?: unknown, isSilence?: boolean}[]} samples
 */
export function toleranceScore(samples) {
  let weightedSum = 0;
  let totalWeight = 0;
  let count = 0;

  for (const sample of samples ?? []) {
    if (!sample || sample.isSilence) continue;

    const cVal = Number(sample.certainty);
    const tVal = Number(sample.tolerance);
    if (!Number.isFinite(cVal) || !Number.isFinite(tVal)) continue;

    const severityMultiplier = 1 + Math.pow(Math.abs(tVal - 2), 1.5);
    const wVal = (1 + cVal) * severityMultiplier;
    if (!Number.isFinite(wVal) || wVal <= 0) continue;

    weightedSum += tVal * wVal;
    totalWeight += wVal;
    count += 1;
  }

  return result(weightedSum, totalWeight, count, 25);
}
