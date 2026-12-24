import { EmailMessage } from "cloudflare:email";
import type { FlagMailer } from "./api-types";
import type { IssueReportInput, IssueType } from "./issue-reports";
const FLAG_FROM_ADDRESS = "flags@theocompass.com";
const FLAG_TO_ADDRESS = "theocompass.project@gmail.com";
export interface IssueReportNotifyEnv {
  DB: D1Database;
  FLAG_EMAIL?: FlagMailer;
  FLAG_EMAIL_FROM?: string;
  FLAG_EMAIL_TO?: string;
  FLAG_WEBHOOK_URL?: string;
}
export type StoredIssueReport = IssueReportInput & {
  id: number;
  dataVersion: string;
  questionText: string | null;
  answerText: string | null;
};
export type NotifyChannel = "email" | "webhook" | null;
const TYPE_LABELS: Record<IssueType, string> = {
  typo: "typo or wording",
  bad_options: "wrong or missing options",
  framing: "loaded framing",
  other: "something else",
};
export function formatReportText(report: StoredIssueReport): string {
  const lines = [
    `Question ${report.questionId}${report.mode ? ` (${report.mode} mode)` : ""}${
      report.questionIndex !== null ? `, position ${report.questionIndex + 1}` : ""
    }`,
  ];
  if (report.questionText) lines.push(`Wording: ${report.questionText}`);
  if (report.answerText) lines.push(`Selected option: ${report.answerText}`);
  else if (report.answerId) lines.push(`Selected option id: ${report.answerId}`);
  lines.push(`Problem: ${TYPE_LABELS[report.issueType]}`);
  lines.push(report.note ? `Note: ${report.note}` : "Note: (none)");
  lines.push("");
  lines.push(
    `Report #${report.id} - open - data ${report.dataVersion}${
      report.appVersion ? ` - app ${report.appVersion}` : ""
    }`,
  );
  return lines.join("\n");
}
export function rawEmail(from: string, to: string, subject: string, body: string): string {
  const domain = from.split("@")[1] || "theocompass.com";
  return [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "",
    body,
  ].join("\r\n");
}
export async function notifyIssueReport(
  env: IssueReportNotifyEnv,
  report: StoredIssueReport,
): Promise<NotifyChannel> {
  const body = formatReportText(report);
  const subject = `[TheoCompass] ${report.issueType} - ${report.questionId}`;
  if (env.FLAG_EMAIL) {
    try {
      const from = env.FLAG_EMAIL_FROM?.trim() || FLAG_FROM_ADDRESS;
      const to = env.FLAG_EMAIL_TO?.trim() || FLAG_TO_ADDRESS;
      await env.FLAG_EMAIL.send(new EmailMessage(from, to, rawEmail(from, to, subject, body)));
      return "email";
    } catch (error) {
      console.error("ISSUE REPORT EMAIL FAILED:", error);
    }
  }
  const webhook = env.FLAG_WEBHOOK_URL?.trim();
  if (webhook) {
    try {
      const target = new URL(webhook);
      if (target.protocol === "https:") {
        await fetch(target.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: `${subject}\n\n${body}`,
            text: `${subject}\n\n${body}`,
            title: subject,
            questionId: report.questionId,
            issueType: report.issueType,
            reportId: report.id,
          }),
        });
        return "webhook";
      }
      console.error("ISSUE REPORT WEBHOOK IGNORED: not an https URL.");
    } catch (error) {
      console.error("ISSUE REPORT WEBHOOK FAILED:", error);
    }
  }
  console.warn(
    env.FLAG_EMAIL || webhook
      ? "ISSUE REPORT NOT NOTIFIED: every configured channel failed."
      : "ISSUE REPORT NOT NOTIFIED: neither the FLAG_EMAIL binding nor FLAG_WEBHOOK_URL is configured.",
  );
  return null;
}
