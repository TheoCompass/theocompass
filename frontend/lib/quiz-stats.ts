import {
  fetchQuizStats,
  FEEDBACK_STANCES,
  type FeedbackStance,
  type QuizStats,
  type RankTally,
} from "./api.ts";
import { formatDay } from "./roadmap.ts";
export const MIN_FEEDBACK = 10;
export const MIN_QUIZZES = 10;
export const BREAKDOWN_RUNS = 50;
export const MIN_JUDGED = 10;
export const OPEN_COLLECTIVE_RESULTS = "theocompass:collective-results";
export function openCollectiveResults(): void {
  window.dispatchEvent(new Event(OPEN_COLLECTIVE_RESULTS));
}
export function formatCount(value: number): string {
  return value.toLocaleString("en-GB");
}
export function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
let cached: QuizStats | null = null;
let inFlight: Promise<QuizStats> | null = null;
export function loadQuizStats(): Promise<QuizStats> {
  if (cached) return Promise.resolve(cached);
  if (!inFlight) {
    inFlight = fetchQuizStats()
      .then((stats) => {
        cached = stats;
        return stats;
      })
      .catch((error: unknown) => {
        inFlight = null;
        throw error;
      });
  }
  return inFlight;
}
export type TopOneMatch = {
  percent: number;
  closePercent: number;
  judged: number;
};
export function hasCurrentCloseness(stats: QuizStats): boolean {
  return (stats.scoreSample ?? 0) >= BREAKDOWN_RUNS;
}
export function hasCurrentFamilyShares(stats: QuizStats): boolean {
  return (stats.familySample ?? 0) >= BREAKDOWN_RUNS;
}
export function topOneMatch(feedback: QuizStats["feedback"]): TopOneMatch | null {
  if (!feedback?.stanceCounts) return null;
  const judged = comparedCount(feedback);
  if (judged < MIN_JUDGED) return null;
  const fit = feedback.stanceCounts.fit ?? 0;
  const close = feedback.stanceCounts.close ?? 0;
  return {
    percent: Math.round((fit / judged) * 100),
    closePercent: Math.round((close / judged) * 100),
    judged,
  };
}
export function comparedCount(feedback: QuizStats["feedback"]): number {
  const counts = feedback?.stanceCounts;
  if (!counts) return 0;
  return (counts.fit ?? 0) + (counts.close ?? 0) + (counts.off ?? 0);
}
export type RankCurvePoint = { rank: number; count: number; share: number };
export type RankCurveView = {
  points: RankCurvePoint[];
  ranked: number;
  none: number;
  judged: number;
  median: number | null;
  p25: number | null;
  p75: number | null;
  p90: number | null;
  maxRank: number;
};
function curveFrom(counts: RankTally | undefined, judged: number | undefined): RankCurveView | null {
  if (!counts?.counts) return null;
  const total = typeof judged === "number" ? judged : counts.ranked + counts.none;
  if (total < MIN_JUDGED) return null;
  const entries = Object.entries(counts.counts)
    .map(([rank, count]) => [Number(rank), Number(count)] as const)
    .filter(([rank, count]) => Number.isInteger(rank) && rank > 0 && count > 0)
    .sort((a, b) => a[0] - b[0]);
  const ranked = entries.reduce((sum, [, count]) => sum + count, 0);
  let cumulative = 0;
  const points = entries.map(([rank, count]) => {
    cumulative += count;
    return { rank, count, share: cumulative / ranked };
  });
  return {
    points,
    ranked,
    none: typeof counts.none === "number" ? counts.none : Math.max(0, total - ranked),
    judged: total,
    median: counts.median ?? null,
    p25: counts.p25 ?? null,
    p75: counts.p75 ?? null,
    p90: counts.p90 ?? null,
    maxRank: entries.length > 0 ? entries[entries.length - 1][0] : 0,
  };
}
export function matchRankCurve(feedback: QuizStats["feedback"]): RankCurveView | null {
  return curveFrom(feedback?.matchRanks, feedback?.matchJudged);
}
export type StanceBar = { stance: FeedbackStance; count: number };
export type StanceView = { buckets: StanceBar[]; judged: number };
export function stanceBreakdown(feedback: QuizStats["feedback"]): StanceView | null {
  if (!feedback?.stanceCounts) return null;
  const buckets = FEEDBACK_STANCES.map((stance) => ({
    stance,
    count: feedback.stanceCounts?.[stance] ?? 0,
  }));
  const total =
    typeof feedback.stanceJudged === "number"
      ? feedback.stanceJudged
      : buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  if (total < MIN_JUDGED) return null;
  return { buckets, judged: total };
}
export type CollectiveFigure = {
  key: "runs" | "closeness" | "rating";
  label: string;
  short: string;
  value: string;
  note: string | null;
};
export function collectiveFigures(stats: QuizStats): CollectiveFigure[] {
  const since = formatDay(stats.trackingSince);
  const median = typeof stats.medianTopMatch === "number" ? stats.medianTopMatch : null;
  const mean = typeof stats.avgTopMatch === "number" ? stats.avgTopMatch : null;
  const closeness =
    stats.totalQuizzes >= BREAKDOWN_RUNS && hasCurrentCloseness(stats) ? median ?? mean : null;
  const sample = stats.scoreSample ?? 0;
  const rating = stats.feedback?.averageRating ?? null;
  const ratings = stats.feedback?.total ?? 0;
  const figures: CollectiveFigure[] = [
    {
      key: "runs",
      label: "Runs recorded",
      short: "runs recorded",
      value: formatCount(stats.totalQuizzes),
      note: since ? `since ${since}` : null,
    },
  ];
  if (closeness !== null) {
    figures.push({
      key: "closeness",
      label: "Median closest match",
      short: "median match",
      value: `${formatScore(closeness)}%`,
      note: sample > 0 ? `over ${formatCount(sample)} scored runs` : null,
    });
  }
  if (rating !== null && ratings >= MIN_FEEDBACK) {
    figures.push({
      key: "rating",
      label: "Quiz experience",
      short: "quiz rating",
      value: `${formatScore(rating)} / 5`,
      note: `from ${formatCount(ratings)} rating${ratings === 1 ? "" : "s"}`,
    });
  }
  return figures;
}
export function hasFeedbackFigures(feedback: QuizStats["feedback"]): boolean {
  if (!feedback) return false;
  const legacyJudged = feedback.accurateYes + feedback.accurateNo;
  return (
    feedback.total >= MIN_FEEDBACK ||
    legacyJudged >= MIN_FEEDBACK ||
    stanceBreakdown(feedback) !== null ||
    matchRankCurve(feedback) !== null
  );
}
