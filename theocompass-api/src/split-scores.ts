export interface AnswerIdsSource {
  isSilence?: boolean;
  answerId?: string | null;
  answerIds?: string[] | null;
}
export interface SplitScoreResult {
  score: number;
  best: number;
  mean: number;
  count: number;
}
export const NEUTRAL_AXIS_VALUE = 50;
export const MAX_SELECTIONS_PER_QUESTION = 8;
export function resolveAnswerIds(userAns: AnswerIdsSource | null | undefined): string[] {
  if (userAns?.isSilence) return [];
  const raw =
    Array.isArray(userAns?.answerIds) && userAns!.answerIds!.length > 0
      ? userAns!.answerIds!
      : [userAns?.answerId ?? ""];
  const ids: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const id = value.trim();
    if (!id || id === "skipped") continue;
    if (ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= MAX_SELECTIONS_PER_QUESTION) break;
  }
  return ids.length > 0 ? ids : [""];
}
export function scoredViewIds(userAns: AnswerIdsSource | null | undefined): string[] {
  const ids = resolveAnswerIds(userAns);
  return ids.length > 0 ? ids : [""];
}
export function schismFactor(certainty: number, tolerance: number, count: number): number {
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 1) return 0;
  const c = Number(certainty);
  const t = Number(tolerance);
  if (!Number.isFinite(c) || !Number.isFinite(t)) return 0;
  const cClamped = Math.min(3, Math.max(0, c));
  const tClamped = Math.min(4, Math.max(0, t));
  return ((4 - tClamped) / 4) * (cClamped / 3);
}
export function applySplitDrag(
  subScores: readonly number[],
  factor: number
): SplitScoreResult | null {
  const values = subScores.filter((value) => Number.isFinite(value));
  if (values.length === 0) return null;
  const best = Math.max(...values);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const f = Number.isFinite(factor) ? Math.min(1, Math.max(0, factor)) : 0;
  return {
    score: best - (best - mean) * f,
    best,
    mean,
    count: values.length,
  };
}
