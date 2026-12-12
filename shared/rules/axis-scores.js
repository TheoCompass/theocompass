/**
 * Axis aggregation arithmetic — the 13th (Tolerance) and 14th (Certainty) axis.
 *
 * One copy of the formula, imported by both consumers:
 *   - scripts/build_precomputed.js   (Node, writes denomination_mode_summary.csv)
 *   - theocompass-api/src/axis-scores.ts (Worker, serves /api/calculate)
 *
 * These functions own the ARITHMETIC only. The inputs stay caller-owned on
 * purpose, because the two callers mean different things by a blank cell:
 *   - a missing priority weight is inferred as neutral by the precompute
 *     engine (`priority ?? 5`) but as "use the default" by the Worker
 *     (`priority || 5`);
 *   - a CSV profile may omit the certainty/tolerance slider for a blank
 *     stance, which the precompute reads as apathetic silence (`C = 0`),
 *     while the Worker defaults an absent answer to the neutral midpoint (2).
 * Those are deliberate data-inference rules, not formula drift (see F6 in
 * docs/audits/2026-12-12-deterministic-foundations.md).
 *
 * Rounding is a presentation choice, applied by each consumer:
 *   - `score` is rounded to 3 decimals here, because the CSV keeps that
 *     resolution and ranking ties depend on it;
 *   - `mean` is the unrounded value, so the Worker can apply its own
 *     one-decimal API boundary without double rounding.
 */

/** Neutral midpoint of both axes, on the 0-100 scale. */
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
 * Certainty axis: affirmed-only, caller-weighted mean of the 0-3 slider
 * values, mapped to 0-100 via x(100/3).
 *
 * Weighting is by question priority, so being certain about the Trinity
 * outranks being certain about a minor question. A tradition that answers
 * "Certain" everywhere still scores exactly 100 regardless of weights — that
 * is semantically correct, not a tie-break failure.
 *
 * @param {{certainty?: unknown, weight?: unknown, isSilence?: boolean}[]} samples
 */
export function certaintyScore(samples) {
  let weightedSum = 0;
  let totalWeight = 0;
  let count = 0;

  for (const sample of samples ?? []) {
    // Affirmed answers only — silence makes no epistemic claim.
    if (!sample || sample.isSilence) continue;

    const cVal = Number(sample.certainty);
    const wVal = Number(sample.weight);
    if (!Number.isFinite(cVal) || !Number.isFinite(wVal) || wVal <= 0) continue;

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
