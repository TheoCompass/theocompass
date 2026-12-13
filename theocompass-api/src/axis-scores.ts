/**
 * Axis aggregation wrappers.
 *
 * The arithmetic lives in `shared/rules/axis-scores.js`, which the precompute
 * engine imports as well — one copy of the formula, two consumers. This module
 * only adds TypeScript types and the API's presentation boundary: the Worker
 * serves axis scores with one decimal, while the shared module keeps three
 * decimals for the calibration CSV.
 *
 * Both axes derive their own weights from (C, T) — see the shared module. Only
 * the meaning of a blank slider is caller-owned: the Worker defaults it to the
 * neutral midpoint (2) while the precompute engine reads an omitted slider as
 * apathetic silence (C = 0, T = 2). See F6 in
 * docs/audits/2026-12-12-deterministic-foundations.md.
 */

import {
  AXIS_FALLBACK,
  certaintyScore,
  toleranceScore,
  toleranceImportance,
} from "../../shared/rules/axis-scores.js";

export { toleranceImportance };

export interface AxisAnswerInput {
  certainty?: number | null;
  tolerance?: number | null;
  isSilence?: boolean;
  silenceType?: "apathetic" | "hostile";
}

/** One affirmed answer: the 0-3 certainty and the 0-4 tolerance it carries. */
export interface WeightedCertaintySample {
  certainty: number;
  tolerance: number;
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
 * Certainty axis: affirmed-only weighted mean of the 0-3 slider values, mapped
 * to 0-100 via x(100/3). Mirrors the tolerance shape on the 0-3 scale:
 * w = (1 + T) * (1 + |C - 1.5|^1.5). A tradition that answers "Certain"
 * everywhere scores exactly 100 regardless of the other slider.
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
