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
export const CERTAINTY_FALLBACK = AXIS_FALLBACK;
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
export function computeCertaintyAxis(
  samples: WeightedCertaintySample[]
): AxisScoreResult {
  return toResult(certaintyScore(samples));
}
export function computeToleranceAxis(
  samples: Pick<AxisAnswerInput, "certainty" | "tolerance" | "isSilence">[]
): AxisScoreResult {
  return toResult(toleranceScore(samples));
}
