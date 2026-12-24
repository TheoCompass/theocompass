import { jsonError } from "./http";
import {
  isQuizMode,
  optionalId,
  optionalLabel,
  optionalNote,
  type QuizMode,
} from "./input-fields";
import {
  notifyIssueReport,
  type IssueReportNotifyEnv,
  type StoredIssueReport,
} from "./issue-reports-notify";
import { adminGate } from "./roadmap";
const HOURLY_CAP_PER_QUESTION = 10;
type IssueReportEnv = IssueReportNotifyEnv & { ADMIN_CODE?: string };
async function countRecentReports(env: IssueReportEnv, questionId: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM issue_reports
     WHERE question_id = ? AND created_at > datetime('now', '-1 hour')`,
  )
    .bind(questionId)
    .first<{ count: number | null }>();
  return Number(row?.count ?? 0);
}
async function lookupQuestionContext(
  env: IssueReportEnv,
  questionId: string,
  answerId: string | null,
): Promise<{ questionText: string | null; answerText: string | null }> {
  try {
    const row = await env.DB.prepare(
      `SELECT q.full_text AS question_text, a.answer_text AS answer_text
         FROM questions q
         LEFT JOIN answer_options a ON a.id = ?
        WHERE q.id = ?`,
    )
      .bind(answerId, questionId)
      .first<{ question_text: string | null; answer_text: string | null }>();
    return {
      questionText: row?.question_text ?? null,
      answerText: row?.answer_text ?? null,
    };
  } catch {
    return { questionText: null, answerText: null };
  }
}
export async function handlePostIssueReport(
  request: Request,
  env: IssueReportEnv,
  headers: HeadersInit,
  ctx: ExecutionContext,
  dataVersion: string,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  const parsed = parseIssueReport(body);
  if (!parsed.ok) {
    return jsonError(parsed.error, 400, headers);
  }
  const report = parsed.value;
  const recent = await countRecentReports(env, report.questionId);
  if (recent >= HOURLY_CAP_PER_QUESTION) {
    return jsonError(
      "Too many reports for this question in the last hour. Please try again later.",
      429,
      headers,
    );
  }
  const context = await lookupQuestionContext(env, report.questionId, report.answerId);
  const result = await env.DB.prepare(
    `INSERT INTO issue_reports
       (flag_id, question_id, answer_id, issue_type, note, mode, question_index,
        app_version, data_version, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', datetime('now'))
     ON CONFLICT(flag_id) DO NOTHING`,
  )
    .bind(
      report.flagId,
      report.questionId,
      report.answerId,
      report.issueType,
      report.note,
      report.mode,
      report.questionIndex,
      report.appVersion,
      dataVersion,
    )
    .run();
  const recorded = Boolean(result.meta && result.meta.changes > 0);
  const id = recorded && result.meta?.last_row_id != null ? Number(result.meta.last_row_id) : null;
  if (recorded && id !== null) {
    const stored: StoredIssueReport = {
      ...report,
      id,
      dataVersion,
      questionText: context.questionText,
      answerText: context.answerText,
    };
    ctx.waitUntil(
      notifyIssueReport(env, stored)
        .then(async (channel) => {
          if (!channel) return;
          await env.DB.prepare(
            "UPDATE issue_reports SET notified_at = datetime('now') WHERE id = ?",
          )
            .bind(id)
            .run();
        })
        .catch((error) => {
          console.error("ISSUE REPORT NOTIFY FAILED:", error);
        }),
    );
  }
  return new Response(JSON.stringify({ status: "success", data: { recorded, id } }), { headers });
}
type ReportRow = {
  id: number;
  question_id: string;
  answer_id: string | null;
  issue_type: string;
  note: string | null;
  mode: string | null;
  question_index: number | null;
  app_version: string | null;
  data_version: string | null;
  status: string;
  notified_at: string | null;
  created_at: string | null;
  updated_at: string | null;
};
const REPORT_COLUMNS = `id, question_id, answer_id, issue_type, note, mode, question_index,
                        app_version, data_version, status, notified_at, created_at, updated_at`;
function reportFrom(row: ReportRow) {
  return {
    id: Number(row.id),
    questionId: row.question_id,
    answerId: row.answer_id,
    issueType: row.issue_type,
    note: row.note,
    mode: row.mode,
    questionIndex: row.question_index,
    appVersion: row.app_version,
    dataVersion: row.data_version,
    status: row.status,
    notifiedAt: row.notified_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export async function handleGetIssueReports(
  request: Request,
  env: IssueReportEnv,
  headers: HeadersInit,
): Promise<Response> {
  const denied = adminGate(request, env, headers);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const statusParam = params.get("status");
  const status = isIssueReportStatus(statusParam) ? statusParam : null;
  const rawLimit = Number(params.get("limit") ?? "");
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.trunc(rawLimit)) : 50;
  const order = "ORDER BY created_at DESC, id DESC LIMIT ?";
  const [rows, counts] = await Promise.all([
    status
      ? env.DB.prepare(`SELECT ${REPORT_COLUMNS} FROM issue_reports WHERE status = ? ${order}`)
          .bind(status, limit)
          .all<ReportRow>()
      : env.DB.prepare(`SELECT ${REPORT_COLUMNS} FROM issue_reports ${order}`)
          .bind(limit)
          .all<ReportRow>(),
    env.DB.prepare("SELECT status, COUNT(*) AS count FROM issue_reports GROUP BY status").all<{
      status: string;
      count: number;
    }>(),
  ]);
  const byStatus: Record<string, number> = {};
  for (const name of ISSUE_REPORT_STATUSES) byStatus[name] = 0;
  for (const row of counts.results ?? []) {
    byStatus[String(row.status)] = Number(row.count ?? 0);
  }
  return new Response(
    JSON.stringify({
      status: "success",
      data: { counts: byStatus, reports: (rows.results ?? []).map(reportFrom) },
    }),
    { headers },
  );
}
export async function handlePatchIssueReport(
  request: Request,
  env: IssueReportEnv,
  headers: HeadersInit,
  id: number,
): Promise<Response> {
  const denied = adminGate(request, env, headers);
  if (denied) return denied;
  let body: { status?: unknown };
  try {
    body = (await request.json()) as { status?: unknown };
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  if (!isIssueReportStatus(body?.status)) {
    return jsonError(`status must be one of: ${ISSUE_REPORT_STATUSES.join(", ")}`, 400, headers);
  }
  const result = await env.DB.prepare(
    "UPDATE issue_reports SET status = ?, updated_at = datetime('now') WHERE id = ?",
  )
    .bind(body.status, id)
    .run();
  if (!result.meta || result.meta.changes === 0) {
    return jsonError(`No report with id ${id}.`, 404, headers);
  }
  const row = await env.DB.prepare(
    `SELECT ${REPORT_COLUMNS} FROM issue_reports WHERE id = ?`,
  )
    .bind(id)
    .first<ReportRow>();
  return new Response(
    JSON.stringify({ status: "success", data: row ? reportFrom(row) : { id, status: body.status } }),
    { headers },
  );
}
export { formatReportText, notifyIssueReport, rawEmail } from "./issue-reports-notify";
export type { NotifyChannel, StoredIssueReport } from "./issue-reports-notify";
export type { FlagMailer } from "./api-types";
export const ISSUE_TYPES = ["typo", "bad_options", "framing", "other"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];
export const ISSUE_REPORT_STATUSES = ["open", "triaged", "fixed", "wont_fix"] as const;
export type IssueReportStatus = (typeof ISSUE_REPORT_STATUSES)[number];
const NOTE_MAX = 500;
function isIssueType(value: unknown): value is IssueType {
  return typeof value === "string" && (ISSUE_TYPES as readonly string[]).includes(value);
}
export function isIssueReportStatus(value: unknown): value is IssueReportStatus {
  return (
    typeof value === "string" && (ISSUE_REPORT_STATUSES as readonly string[]).includes(value)
  );
}
function optionalIndex(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.trunc(value);
  return rounded >= 0 && rounded <= 500 ? rounded : null;
}
export type IssueReportInput = {
  flagId: string;
  questionId: string;
  answerId: string | null;
  issueType: IssueType;
  note: string | null;
  mode: QuizMode | null;
  questionIndex: number | null;
  appVersion: string | null;
};
type ParseResult = { ok: true; value: IssueReportInput } | { ok: false; error: string };
export function parseIssueReport(body: unknown): ParseResult {
  const payload = (body ?? {}) as Record<string, unknown>;
  const flagId = typeof payload.flagId === "string" ? payload.flagId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(flagId)) {
    return { ok: false, error: "flagId must be 8-64 characters of [A-Za-z0-9_-]." };
  }
  const questionId = optionalId(payload.questionId);
  if (!questionId) {
    return { ok: false, error: "questionId must be 1-64 characters of [A-Za-z0-9_-]." };
  }
  if (!isIssueType(payload.issueType)) {
    return { ok: false, error: `issueType must be one of: ${ISSUE_TYPES.join(", ")}.` };
  }
  return {
    ok: true,
    value: {
      flagId,
      questionId,
      answerId: optionalId(payload.answerId),
      issueType: payload.issueType,
      note: optionalNote(payload.note, NOTE_MAX),
      mode: isQuizMode(payload.mode) ? payload.mode : null,
      questionIndex: optionalIndex(payload.questionIndex),
      appVersion: optionalLabel(payload.appVersion, 24),
    },
  };
}
