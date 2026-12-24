import { request } from "./http.ts";
import { isRecord } from "./guards.ts";
import { postRecordedOutcome, rethrowNotFound, sendJson, shapeError } from "./api-shape.ts";
import type { FeedbackStance } from "./api-stats.ts";
export interface QuizFeedback {
  sessionId: string;
  rating: number;
  fitStance?: FeedbackStance | null;
  familyRank?: number | null;
  familyName?: string | null;
  matchRankPos?: number | null;
  matchName?: string | null;
  matchRankScope?: number | null;
  accurate?: boolean | null;
  comment?: string | null;
  mode?: "quick" | "standard" | "deep" | null;
  topMatchId?: string | null;
  topMatchName?: string | null;
  answeredCount?: number | null;
  appVersion?: string | null;
}
export type FeedbackOutcome = "recorded" | "duplicate" | "failed";
export function submitQuizFeedback(feedback: QuizFeedback): Promise<FeedbackOutcome> {
  return postRecordedOutcome("/api/feedback", feedback, "Failed to send feedback");
}
export type FeedbackStatus = "new" | "reviewed" | "hidden";
export interface FeedbackRow {
  id: number;
  rating: number | null;
  ratingMetric?: "experience" | "fit";
  accurate: boolean | null;
  fitStance?: FeedbackStance | null;
  familyRank?: number | null;
  matchRankPos?: number | null;
  comment: string | null;
  mode: string | null;
  topMatchId: string | null;
  topMatchName: string | null;
  answeredCount: number | null;
  appVersion: string | null;
  dataVersion: string | null;
  status: FeedbackStatus;
  createdAt: string | null;
}
export interface FeedbackCounts {
  new: number;
  reviewed: number;
  hidden: number;
  commented: number;
}
export interface FeedbackQueue {
  counts: FeedbackCounts;
  feedback: FeedbackRow[];
}
export type FeedbackFilter = "commented" | "all" | FeedbackStatus;
export async function fetchFeedbackQueue(
  code: string,
  options: { filter?: FeedbackFilter; limit?: number } = {}
): Promise<FeedbackQueue> {
  const filter = options.filter ?? "commented";
  const params = new URLSearchParams();
  if (filter === "commented") params.set("commented", "1");
  else if (filter !== "all") params.set("status", filter);
  if (options.limit) params.set("limit", String(options.limit));
  const query = params.toString();
  const body = await request<{ data?: FeedbackQueue }>(
    `/api/feedback${query ? `?${query}` : ""}`,
    {},
    { adminCode: code, fallback: "Could not load the feedback queue" }
  );
  const queue: unknown = body.data;
  if (!isRecord(queue) || !isRecord(queue.counts) || !Array.isArray(queue.feedback)) {
    throw shapeError("The feedback queue came back empty", body);
  }
  return queue as unknown as FeedbackQueue;
}
export async function setFeedbackStatus(
  id: number,
  status: FeedbackStatus,
  code: string
): Promise<FeedbackRow> {
  let body: { data?: FeedbackRow };
  try {
    body = await sendJson<{ data?: FeedbackRow }>(
      "PATCH",
      `/api/feedback/${id}`,
      { status },
      { adminCode: code, fallback: "Could not update the feedback row" }
    );
  } catch (error) {
    rethrowNotFound(error, "That row no longer exists — reload the page.");
  }
  const row: unknown = body.data;
  if (!isRecord(row) || typeof row.id !== "number") {
    throw shapeError("The update came back empty", body);
  }
  return row as unknown as FeedbackRow;
}
