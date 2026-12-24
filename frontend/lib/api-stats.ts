import { fetchWrappedData, sendJson } from "./api-shape.ts";
export interface RankTally {
  counts: Record<number, number>;
  none: number;
  ranked: number;
  median: number | null;
  p25: number | null;
  p75: number | null;
  p90: number | null;
}
export const FEEDBACK_STANCES = ["fit", "close", "off", "exploring"] as const;
export type FeedbackStance = (typeof FEEDBACK_STANCES)[number];
export interface QuizStats {
  totalQuizzes: number;
  today: number;
  last7Days: number;
  trackingSince: string | null;
  byMode: Record<string, number>;
  topFamilies: Array<{ name: string; count: number }>;
  topMatches: Array<{ name: string; count: number }>;
  avgTopMatch: number | null;
  medianTopMatch?: number | null;
  daily?: Array<{ date: string; count: number }>;
  scoreHistogram?: number[];
  scoreSample?: number;
  familySample?: number;
  matchSample?: number;
  distinctFamilies?: number;
  posture?: { tolerance: number | null; certainty: number | null; sample: number };
  feedback?: {
    total: number;
    averageRating: number | null;
    accurateYes: number;
    accurateNo: number;
    ratingHistogram: number[];
    matchJudged?: number;
    matchRanks?: RankTally;
    stanceJudged?: number;
    stanceCounts?: Record<FeedbackStance, number>;
  };
}
export function fetchQuizStats(): Promise<QuizStats> {
  return fetchWrappedData<QuizStats>(
    "/api/stats",
    { fallback: "Stats unavailable" },
    "Stats response was empty"
  );
}
export interface QuizCompletion {
  sessionId: string;
  mode: "quick" | "standard" | "deep";
  answeredCount: number;
  topFamily: string | null;
  topMatchId: string | null;
  topMatchName: string | null;
  topMatchScore: number | null;
  userTolerance: number | null;
  userCertainty: number | null;
}
export function createClientId(): string {
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return uuid.slice(0, 64);
}
export function createQuizSessionId(): string {
  return createClientId();
}
export async function recordQuizCompletion(completion: QuizCompletion): Promise<boolean> {
  try {
    const body = await sendJson<{ data?: { recorded?: boolean } }>(
      "POST",
      "/api/quiz/events",
      completion,
      { fallback: "Failed to record quiz completion" }
    );
    return Boolean(body.data?.recorded);
  } catch {
    return false;
  }
}
