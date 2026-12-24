export type CountRow = { count: number | null };
export type GroupRow = { key: string | null; count: number | null };
export type DailyRow = { day: string | null; count: number | null };
export type HistogramRow = { bucket: number | null; count: number | null };
export type SampleRow = {
  family_sample: number | null;
  match_sample: number | null;
  score_sample: number | null;
  distinct_families: number | null;
};
export type MedianRow = { median: number | null };
export type PostureRow = {
  tolerance: number | null;
  certainty: number | null;
  sample: number | null;
};
export type FeedbackRow = {
  total: number | null;
  average: number | null;
  accurate_yes: number | null;
  accurate_no: number | null;
  rating_1: number | null;
  rating_2: number | null;
  rating_3: number | null;
  rating_4: number | null;
  rating_5: number | null;
  stance_fit: number | null;
  stance_close: number | null;
  stance_off: number | null;
  stance_exploring: number | null;
  stance_judged: number | null;
};
export type RankRow = { rank: number | null; count: number | null };
export type RankTally = {
  counts: Record<number, number>;
  none: number;
  ranked: number;
  median: number | null;
  p25: number | null;
  p75: number | null;
  p90: number | null;
};
export const DAILY_DAYS = 14;
export const HISTOGRAM_BUCKETS = 20;
export function numeric(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
export function numberFrom(row: CountRow | undefined | null): number {
  return numeric(row?.count);
}
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
export function groupsFrom(
  rows: GroupRow[] | undefined,
): Array<{ name: string; count: number }> {
  if (!rows) return [];
  return rows
    .filter((row) => row.key)
    .map((row) => ({ name: String(row.key), count: numberFrom(row) }));
}
function lastUtcDays(count: number): string[] {
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, index) =>
    new Date(today - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}
export function dailyFrom(rows: DailyRow[] | undefined): Array<{ date: string; count: number }> {
  const counts = new Map<string, number>();
  for (const row of rows ?? []) {
    if (row.day) counts.set(row.day, numeric(row.count));
  }
  return lastUtcDays(DAILY_DAYS).map((date) => ({ date, count: counts.get(date) ?? 0 }));
}
export function histogramFrom(rows: HistogramRow[] | undefined): number[] {
  const histogram = new Array<number>(HISTOGRAM_BUCKETS).fill(0);
  for (const row of rows ?? []) {
    const bucket = row.bucket;
    if (typeof bucket !== "number" || !Number.isInteger(bucket)) continue;
    if (bucket < 0 || bucket >= histogram.length) continue;
    histogram[bucket] = numeric(row.count);
  }
  return histogram;
}
function quantileRank(
  places: number[],
  counts: Record<number, number>,
  ranked: number,
  share: number,
): number | null {
  if (ranked <= 0 || places.length === 0) return null;
  const threshold = ranked * share;
  let seen = 0;
  for (const place of places) {
    seen += counts[place] ?? 0;
    if (seen >= threshold) return place;
  }
  return places[places.length - 1] ?? null;
}
export function rankTallyFrom(rows: RankRow[] | undefined): RankTally {
  const counts: Record<number, number> = {};
  let none = 0;
  for (const row of rows ?? []) {
    const rank = row.rank;
    const count = numeric(row.count);
    if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 0 || count <= 0) continue;
    if (rank === 0) none += count;
    else counts[rank] = (counts[rank] ?? 0) + count;
  }
  const places = Object.keys(counts)
    .map(Number)
    .sort((a, b) => a - b);
  const ranked = places.reduce((sum, place) => sum + (counts[place] ?? 0), 0);
  return {
    counts,
    none,
    ranked,
    median: quantileRank(places, counts, ranked, 0.5),
    p25: quantileRank(places, counts, ranked, 0.25),
    p75: quantileRank(places, counts, ranked, 0.75),
    p90: quantileRank(places, counts, ranked, 0.9),
  };
}
export function feedbackFrom(row: FeedbackRow | undefined, match: RankTally) {
  const total = numeric(row?.total);
  const average = row?.average;
  return {
    total,
    averageRating: typeof average === "number" ? round1(average) : null,
    accurateYes: numeric(row?.accurate_yes),
    accurateNo: numeric(row?.accurate_no),
    ratingHistogram: [
      numeric(row?.rating_1),
      numeric(row?.rating_2),
      numeric(row?.rating_3),
      numeric(row?.rating_4),
      numeric(row?.rating_5),
    ],
    matchJudged: match.ranked + match.none,
    matchRanks: match,
    stanceJudged: numeric(row?.stance_judged),
    stanceCounts: {
      fit: numeric(row?.stance_fit),
      close: numeric(row?.stance_close),
      off: numeric(row?.stance_off),
      exploring: numeric(row?.stance_exploring),
    },
  };
}
