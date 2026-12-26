import { jsonError } from "./http";
import { isQuizMode, optionalInt, optionalLabel, type QuizMode } from "./input-fields";
import {
  dailyFrom,
  feedbackFrom,
  groupsFrom,
  histogramFrom,
  numberFrom,
  numeric,
  rankTallyFrom,
  round1,
  type CountRow,
  type DailyRow,
  type FeedbackRow,
  type GroupRow,
  type HistogramRow,
  type MedianRow,
  type PostureRow,
  type RankRow,
  type SampleRow,
} from "./quiz-stats-aggregate";
export type { RankTally } from "./quiz-stats-aggregate";
type StatsEnv = { DB: D1Database };
const CACHE_TTL_MS = 60_000;
let cachedStats: { payload: string; expiresAt: number; dataVersion: string } | null = null;
export function invalidateStatsCache(): void {
  cachedStats = null;
}
export async function handlePostQuizEvent(
  request: Request,
  env: StatsEnv,
  headers: HeadersInit,
  dataVersion: string,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  const parsed = parseQuizEvent(body);
  if (!parsed.ok) {
    return jsonError(parsed.error, 400, headers);
  }
  const event = parsed.value;
  const result = await env.DB.prepare(
    `INSERT INTO quiz_events
       (session_id, mode, top_family, top_match_id, top_match_name, top_match_score,
        answered_count, user_tolerance, user_certainty, data_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id) DO NOTHING`,
  )
    .bind(
      event.sessionId,
      event.mode,
      event.topFamily,
      event.topMatchId,
      event.topMatchName,
      event.topMatchScore,
      event.answeredCount,
      event.userTolerance,
      event.userCertainty,
      dataVersion,
    )
    .run();
  const recorded = Boolean(result.meta && result.meta.changes > 0);
  if (recorded) invalidateStatsCache();
  return new Response(
    JSON.stringify({ status: "success", data: { recorded, sessionId: event.sessionId } }),
    { headers },
  );
}
export async function handleGetStats(
  env: StatsEnv,
  headers: HeadersInit,
  dataVersion: string,
): Promise<Response> {
  const now = Date.now();
  if (
    cachedStats &&
    cachedStats.expiresAt > now &&
    cachedStats.dataVersion === dataVersion
  ) {
    return new Response(cachedStats.payload, {
      headers: { ...headers, "Cache-Control": "public, max-age=300" },
    });
  }
  const [
    totals,
    today,
    last7,
    byMode,
    families,
    matches,
    scores,
    daily,
    histogram,
    samples,
    median,
    posture,
    feedback,
    matchRanks,
  ] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS count, MIN(created_at) AS since FROM quiz_events"),
    env.DB.prepare("SELECT COUNT(*) AS count FROM quiz_events WHERE date(created_at) = date('now')"),
    env.DB.prepare(
      "SELECT COUNT(*) AS count FROM quiz_events WHERE date(created_at) >= date('now', '-6 days')",
    ),
    env.DB.prepare("SELECT mode AS key, COUNT(*) AS count FROM quiz_events GROUP BY mode"),
    env.DB.prepare(
      `SELECT top_family AS key, COUNT(*) AS count FROM quiz_events
       WHERE data_version = ? AND top_family IS NOT NULL AND top_family <> ''
       GROUP BY top_family ORDER BY count DESC, top_family ASC LIMIT 5`,
    ).bind(dataVersion),
    env.DB.prepare(
      `SELECT top_match_name AS key, COUNT(*) AS count FROM quiz_events
       WHERE data_version = ? AND top_match_name IS NOT NULL AND top_match_name <> ''
       GROUP BY top_match_name ORDER BY count DESC, top_match_name ASC LIMIT 5`,
    ).bind(dataVersion),
    env.DB.prepare(
      `SELECT AVG(top_match_score) AS average FROM quiz_events
       WHERE data_version = ? AND top_match_score IS NOT NULL`,
    ).bind(dataVersion),
    env.DB.prepare(
      `SELECT date(created_at) AS day, COUNT(*) AS count FROM quiz_events
       WHERE date(created_at) >= date('now', '-13 days')
       GROUP BY day ORDER BY day ASC`,
    ),
    env.DB.prepare(
      `SELECT MIN(19, MAX(0, CAST(top_match_score / 5 AS INTEGER))) AS bucket,
              COUNT(*) AS count
       FROM quiz_events
       WHERE data_version = ? AND top_match_score IS NOT NULL
       GROUP BY bucket ORDER BY bucket ASC`,
    ).bind(dataVersion),
    env.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM quiz_events
           WHERE data_version = ? AND top_family IS NOT NULL AND top_family <> '') AS family_sample,
         (SELECT COUNT(*) FROM quiz_events
           WHERE data_version = ? AND top_match_name IS NOT NULL AND top_match_name <> '') AS match_sample,
         (SELECT COUNT(*) FROM quiz_events
           WHERE data_version = ? AND top_match_score IS NOT NULL) AS score_sample,
         (SELECT COUNT(DISTINCT top_family) FROM quiz_events
           WHERE data_version = ? AND top_family IS NOT NULL AND top_family <> '') AS distinct_families`,
    ).bind(dataVersion, dataVersion, dataVersion, dataVersion),
    env.DB.prepare(
      `WITH ranked AS (
         SELECT top_match_score AS score,
                ROW_NUMBER() OVER (ORDER BY top_match_score) AS rn,
                COUNT(*) OVER () AS n
         FROM quiz_events
         WHERE data_version = ? AND top_match_score IS NOT NULL
       )
       SELECT AVG(score) AS median
       FROM ranked
       WHERE rn IN ((n + 1) / 2, (n + 2) / 2)`,
    ).bind(dataVersion),
    env.DB.prepare(
      `SELECT AVG(user_tolerance) AS tolerance,
              AVG(user_certainty) AS certainty,
              COUNT(*) AS sample
       FROM quiz_events
       WHERE user_tolerance IS NOT NULL AND user_certainty IS NOT NULL`,
    ),
    env.DB.prepare(
      `SELECT SUM(CASE WHEN rating_metric = 'experience' THEN 1 ELSE 0 END) AS total,
              AVG(CASE WHEN rating_metric = 'experience' THEN rating END) AS average,
              SUM(CASE WHEN accurate = 1 THEN 1 ELSE 0 END) AS accurate_yes,
              SUM(CASE WHEN accurate = 0 THEN 1 ELSE 0 END) AS accurate_no,
              SUM(CASE WHEN rating_metric = 'experience' AND rating = 1 THEN 1 ELSE 0 END) AS rating_1,
              SUM(CASE WHEN rating_metric = 'experience' AND rating = 2 THEN 1 ELSE 0 END) AS rating_2,
              SUM(CASE WHEN rating_metric = 'experience' AND rating = 3 THEN 1 ELSE 0 END) AS rating_3,
              SUM(CASE WHEN rating_metric = 'experience' AND rating = 4 THEN 1 ELSE 0 END) AS rating_4,
              SUM(CASE WHEN rating_metric = 'experience' AND rating = 5 THEN 1 ELSE 0 END) AS rating_5,
              -- The stance (0008), four mutually exclusive answers. Unlike the two
              -- position sums this one also counts 'exploring', and stance_judged
              -- is the sum of the four: it is a different population from
              -- accurate_yes + accurate_no, because 'exploring' rows are judged
              -- here and NULL in the accuracy column.
              SUM(CASE WHEN fit_stance = 'fit' THEN 1 ELSE 0 END) AS stance_fit,
              SUM(CASE WHEN fit_stance = 'close' THEN 1 ELSE 0 END) AS stance_close,
              SUM(CASE WHEN fit_stance = 'off' THEN 1 ELSE 0 END) AS stance_off,
              SUM(CASE WHEN fit_stance = 'exploring' THEN 1 ELSE 0 END) AS stance_exploring,
              SUM(CASE WHEN fit_stance IS NOT NULL THEN 1 ELSE 0 END) AS stance_judged
       FROM feedback
       WHERE rating IS NOT NULL AND status <> 'hidden'`,
    ),
    env.DB.prepare(
      `SELECT match_rank_pos AS rank, COUNT(*) AS count
       FROM feedback
       WHERE rating IS NOT NULL AND status <> 'hidden' AND match_rank_pos IS NOT NULL
       GROUP BY match_rank_pos ORDER BY match_rank_pos ASC`,
    ),
  ]);
  const totalRow = (totals.results?.[0] ?? {}) as CountRow & { since?: string | null };
  const modeCounts: Record<QuizMode, number> = { quick: 0, standard: 0, deep: 0 };
  for (const row of (byMode.results ?? []) as GroupRow[]) {
    if (isQuizMode(row.key)) modeCounts[row.key] = numberFrom(row);
  }
  const average = ((scores.results?.[0] ?? {}) as { average?: number | null }).average;
  const sampleRow = (samples.results?.[0] ?? {}) as SampleRow;
  const medianRow = (median.results?.[0] ?? {}) as MedianRow;
  const postureRow = (posture.results?.[0] ?? {}) as PostureRow;
  const feedbackRow = (feedback.results?.[0] ?? {}) as FeedbackRow;
  const matchTally = rankTallyFrom((matchRanks.results ?? []) as RankRow[]);
  const payload = JSON.stringify({
    status: "success",
    data: {
      totalQuizzes: numberFrom(totalRow),
      today: numberFrom((today.results?.[0] ?? {}) as CountRow),
      last7Days: numberFrom((last7.results?.[0] ?? {}) as CountRow),
      trackingSince: totalRow.since ?? null,
      byMode: modeCounts,
      topFamilies: groupsFrom((families.results ?? []) as GroupRow[]),
      topMatches: groupsFrom((matches.results ?? []) as GroupRow[]),
      avgTopMatch: typeof average === "number" ? round1(average) : null,
      medianTopMatch: typeof medianRow.median === "number" ? round1(medianRow.median) : null,
      daily: dailyFrom((daily.results ?? []) as DailyRow[]),
      scoreHistogram: histogramFrom((histogram.results ?? []) as HistogramRow[]),
      scoreSample: numeric(sampleRow.score_sample),
      familySample: numeric(sampleRow.family_sample),
      matchSample: numeric(sampleRow.match_sample),
      distinctFamilies: numeric(sampleRow.distinct_families),
      posture: {
        tolerance: typeof postureRow.tolerance === "number" ? round1(postureRow.tolerance) : null,
        certainty: typeof postureRow.certainty === "number" ? round1(postureRow.certainty) : null,
        sample: numeric(postureRow.sample),
      },
      feedback: feedbackFrom(feedbackRow, matchTally),
    },
    updatedAt: new Date().toISOString(),
  });
  cachedStats = { payload, expiresAt: now + CACHE_TTL_MS, dataVersion };
  return new Response(payload, {
    headers: { ...headers, "Cache-Control": "public, max-age=300" },
  });
}
function optionalScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const clamped = Math.min(100, Math.max(0, value));
  return Math.round(clamped * 10) / 10;
}
export type QuizEventInput = {
  sessionId: string;
  mode: QuizMode;
  answeredCount: number;
  topFamily: string | null;
  topMatchId: string | null;
  topMatchName: string | null;
  topMatchScore: number | null;
  userTolerance: number | null;
  userCertainty: number | null;
};
type ParseResult = { ok: true; value: QuizEventInput } | { ok: false; error: string };
export function parseQuizEvent(body: unknown): ParseResult {
  const payload = (body ?? {}) as Record<string, unknown>;
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) {
    return { ok: false, error: "sessionId must be 8-64 characters of [A-Za-z0-9_-]." };
  }
  const mode = payload.mode;
  if (mode !== "quick" && mode !== "standard" && mode !== "deep") {
    return { ok: false, error: "mode must be one of: quick, standard, deep." };
  }
  const answeredCount = optionalInt(payload.answeredCount, 1, 200);
  if (answeredCount === null) {
    return { ok: false, error: "answeredCount must be an integer between 1 and 200." };
  }
  return {
    ok: true,
    value: {
      sessionId,
      mode,
      answeredCount,
      topFamily: optionalLabel(payload.topFamily, 80),
      topMatchId: optionalLabel(payload.topMatchId, 120),
      topMatchName: optionalLabel(payload.topMatchName, 120),
      topMatchScore: optionalScore(payload.topMatchScore),
      userTolerance: optionalInt(payload.userTolerance, 0, 100),
      userCertainty: optionalInt(payload.userCertainty, 0, 100),
    },
  };
}
