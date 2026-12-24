import { jsonError } from "./http";
import {
  FEEDBACK_STATUSES,
  isFeedbackStatus,
  parseFeedback,
  parseStance,
} from "./feedback-parse";
import { invalidateStatsCache } from "./quiz-stats";
import { adminGate } from "./roadmap";
import { loadVocabulary } from "./vocabulary";
export async function handlePostFeedback(
  request: Request,
  env: FeedbackQueueEnv,
  headers: HeadersInit,
  dataVersion: string,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  const vocabulary = await loadVocabulary(env);
  const parsed = parseFeedback(body, vocabulary);
  if (!parsed.ok) {
    return jsonError(parsed.error, 400, headers);
  }
  const feedback = parsed.value;
  const recent = await countRecentFeedback(env);
  if (recent >= HOURLY_CAP) {
    return jsonError("Too much feedback in the last hour. Please try again later.", 429, headers);
  }
  const result = await env.DB.prepare(
    `INSERT INTO feedback
       (session_id, rating, accurate, fit_stance, family_rank, match_rank_pos,
        comment, mode, top_match_id, top_match_name, answered_count, app_version, data_version,
        status, rating_metric)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'experience')
     ON CONFLICT(session_id) DO NOTHING`,
  )
    .bind(
      feedback.sessionId,
      feedback.rating,
      feedback.accurate,
      feedback.fitStance,
      feedback.familyRank,
      feedback.matchRankPos,
      feedback.comment,
      feedback.mode,
      feedback.topMatchId,
      feedback.topMatchName,
      feedback.answeredCount,
      feedback.appVersion,
      dataVersion,
    )
    .run();
  const recorded = Boolean(result.meta && result.meta.changes > 0);
  if (recorded) invalidateStatsCache();
  return new Response(
    JSON.stringify({ status: "success", data: { recorded, sessionId: feedback.sessionId } }),
    { headers },
  );
}
const HOURLY_CAP = 120;
type FeedbackQueueEnv = { DB: D1Database; ADMIN_CODE?: string; THEOCOMPASS_CACHE?: KVNamespace };
async function countRecentFeedback(env: FeedbackQueueEnv): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM feedback WHERE created_at > datetime('now', '-1 hour')`,
  ).first<{ count: number | null }>();
  return Number(row?.count ?? 0);
}
type FeedbackRow = {
  id: number;
  rating: number | null;
  accurate: number | null;
  fit_stance: string | null;
  family_rank: number | null;
  match_rank_pos: number | null;
  comment: string | null;
  mode: string | null;
  top_match_id: string | null;
  top_match_name: string | null;
  answered_count: number | null;
  app_version: string | null;
  data_version: string | null;
  status: string;
  rating_metric: string;
  created_at: string | null;
};
const FEEDBACK_COLUMNS = `id, rating, accurate, fit_stance, family_rank, match_rank_pos,
                          comment, mode, top_match_id, top_match_name, answered_count, app_version,
                          data_version, status, rating_metric, created_at`;
function feedbackFrom(row: FeedbackRow) {
  return {
    id: Number(row.id),
    rating: row.rating,
    ratingMetric: row.rating_metric,
    accurate: row.accurate === 1 ? true : row.accurate === 0 ? false : null,
    fitStance: parseStance(row.fit_stance),
    familyRank: typeof row.family_rank === "number" ? row.family_rank : null,
    matchRankPos: typeof row.match_rank_pos === "number" ? row.match_rank_pos : null,
    comment: row.comment,
    mode: row.mode,
    topMatchId: row.top_match_id,
    topMatchName: row.top_match_name,
    answeredCount: row.answered_count,
    appVersion: row.app_version,
    dataVersion: row.data_version,
    status: row.status,
    createdAt: row.created_at,
  };
}
export async function handleGetFeedback(
  request: Request,
  env: FeedbackQueueEnv,
  headers: HeadersInit,
): Promise<Response> {
  const denied = adminGate(request, env, headers);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const statusParam = params.get("status");
  const status = isFeedbackStatus(statusParam) ? statusParam : null;
  const commented = /^(1|true|yes)$/i.test(params.get("commented") ?? "");
  const rawLimit = Number(params.get("limit") ?? "");
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.trunc(rawLimit)) : 50;
  const filters: string[] = [];
  const bindings: (string | number)[] = [];
  if (status) {
    filters.push("status = ?");
    bindings.push(status);
  }
  if (commented) filters.push("comment IS NOT NULL");
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const [rows, counts] = await Promise.all([
    env.DB.prepare(
      `SELECT ${FEEDBACK_COLUMNS} FROM feedback ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
      .bind(...bindings, limit)
      .all<FeedbackRow>(),
    env.DB.prepare(
      `SELECT status, COUNT(*) AS count,
              SUM(CASE WHEN comment IS NOT NULL THEN 1 ELSE 0 END) AS commented
         FROM feedback GROUP BY status`,
    ).all<{ status: string; count: number; commented: number | null }>(),
  ]);
  const byStatus: Record<string, number> = {};
  for (const name of FEEDBACK_STATUSES) byStatus[name] = 0;
  let commentedCount = 0;
  for (const row of counts.results ?? []) {
    byStatus[String(row.status)] = Number(row.count ?? 0);
    commentedCount += Number(row.commented ?? 0);
  }
  byStatus.commented = commentedCount;
  return new Response(
    JSON.stringify({
      status: "success",
      data: { counts: byStatus, feedback: (rows.results ?? []).map(feedbackFrom) },
    }),
    { headers },
  );
}
export async function handlePatchFeedback(
  request: Request,
  env: FeedbackQueueEnv,
  headers: HeadersInit,
  id: number,
): Promise<Response> {
  const denied = adminGate(request, env, headers);
  if (denied) return denied;
  if (!Number.isInteger(id) || id <= 0) {
    return jsonError("Expected a numeric feedback id.", 400, headers);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  const status = (body as { status?: unknown } | null)?.status;
  if (!isFeedbackStatus(status)) {
    return jsonError(`status must be one of: ${FEEDBACK_STATUSES.join(", ")}`, 400, headers);
  }
  const result = await env.DB.prepare("UPDATE feedback SET status = ? WHERE id = ?")
    .bind(status, id)
    .run();
  if (Number(result.meta?.changes ?? 0) === 0) {
    return jsonError(`No feedback with id ${id}.`, 404, headers);
  }
  invalidateStatsCache();
  const row = await env.DB.prepare(`SELECT ${FEEDBACK_COLUMNS} FROM feedback WHERE id = ?`)
    .bind(id)
    .first<FeedbackRow>();
  return new Response(
    JSON.stringify({
      status: "success",
      data: row ? feedbackFrom(row) : { id, status },
    }),
    { headers },
  );
}
export {
  FAMILY_RANK_MAX,
  FEEDBACK_STANCES,
  MATCH_RANK_POS_MAX,
  parseAccurate,
  parseFeedback,
  parseRank,
  parseScope,
  parseStance,
} from "./feedback-parse";
export type { FeedbackInput, FeedbackStance, FeedbackStatus } from "./feedback-parse";
