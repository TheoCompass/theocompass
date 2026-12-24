import { postRecordedOutcome } from "./api-shape.ts";
export type IssueType = "typo" | "bad_options" | "framing" | "other";
export interface IssueReport {
  flagId: string;
  questionId: string;
  issueType: IssueType;
  answerId?: string | null;
  note?: string | null;
  mode?: "quick" | "standard" | "deep" | null;
  questionIndex?: number | null;
  appVersion?: string | null;
}
export type IssueReportOutcome = "recorded" | "duplicate" | "failed";
export function reportQuestionIssue(report: IssueReport): Promise<IssueReportOutcome> {
  return postRecordedOutcome("/api/issue-reports", report, "Failed to send the issue report");
}
