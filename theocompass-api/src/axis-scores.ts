/**
 * Axis aggregation wrappers.
 *
 * The arithmetic lives in `shared/rules/axis-scores.js`, which the precompute
 * engine imports as well — one copy of the formula, two consumers. This module
 * only adds TypeScript types and the API's presentation boundary: the Worker
 * serves axis scores with one decimal, while the shared module keeps three
 * decimals for the calibration CSV.
 *
 * The weights are still derived by the caller, on purpose: a blank priority is
 * inferred differently here (`priority || 5`) and in the precompute engine
 * (`priority ?? 5`), and an absent slider defaults to the neutral midpoint
 * here but reads as apathetic silence in the CSV profile. See F6 in
 * docs/audits/2026-12-12-deterministic-foundations.md.
 */

import {
  AXIS_FALLBACK,
  certaintyScore,
  toleranceScore,
} from "../../shared/rules/axis-scores.js";

export interface AxisAnswerInput {
  certainty?: number | null;
  tolerance?: number | null;
  isSilence?: boolean;
  silenceType?: "apathetic" | "hostile";
}

/** A certainty observation already weighted by its question's priority. */
export interface WeightedCertaintySample {
  certainty: number;
  weight: number;
  isSilence?: boolean;
}

export interface AxisScoreResult {
  score: number;
  weightedSum: number;
  totalWeight: number;
  count: number;
}

/** Neutral midpoint of the 0-3 certainty scale, expressed on 0-100. */
export const CERTAINTY_FALLBACK = AXIS_FALLBACK;

/** The Worker's API boundary: one decimal, from the unrounded mean. */
function toApiScore(mean: number): number {
  return Number(mean.toFixed(1));
}

function toResult(sample: {
  mean: number;
  weightedSum: number;
  totalWeight: number;
  count: number;
}): AxisScoreResult {
  return {
    score: toApiScore(sample.mean),
    weightedSum: sample.weightedSum,
    totalWeight: sample.totalWeight,
    count: sample.count,
  };
}

/**
 * Certainty axis: affirmed-only, priority-weighted mean of the 0-3 slider
 * values, mapped to 0-100 via x(100/3).
 *
 * A tradition that answers "Certain" everywhere scores exactly 100 regardless
 * of weights -- that is semantically correct, not a tie-break failure.
 * Priority weighting only re-ranks traditions that are selectively certain.
 */
export function computeCertaintyAxis(
  samples: WeightedCertaintySample[]
): AxisScoreResult {
  return toResult(certaintyScore(samples));
}

/**
 * Tolerance axis: affirmed-only weighted mean of the 0-4 slider values on
 * 0-100. The weight scales up exponentially as T moves away from neutral (2),
 * amplified by the answer's certainty.
 */
export function computeToleranceAxis(
  samples: Pick<AxisAnswerInput, "certainty" | "tolerance" | "isSilence">[]
): AxisScoreResult {
  return toResult(toleranceScore(samples));
}
