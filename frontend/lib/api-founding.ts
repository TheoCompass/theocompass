import { request } from "./http.ts";
import { isRecord } from "./guards.ts";
import { sendJson, shapeError } from "./api-shape.ts";
export type FoundingMemberSource = "home" | "results";
export interface FoundingMemberSignup {
  email: string;
  source: FoundingMemberSource;
  locale?: string;
  website?: string;
}
export async function joinFoundingMembers(signup: FoundingMemberSignup): Promise<boolean> {
  try {
    const body = await sendJson<{ ok?: unknown }>("POST", "/api/founding-members", signup, {
      fallback: "Failed to join the founding members",
    });
    return body?.ok === true;
  } catch {
    return false;
  }
}
export interface FoundingMemberRow {
  id: number;
  email: string;
  source: string;
  locale: string | null;
  createdAt: string;
}
export interface FoundingMembersList {
  total: number;
  members: FoundingMemberRow[];
}
function isFoundingMemberRow(value: unknown): value is FoundingMemberRow {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "number" &&
    typeof value.email === "string" &&
    typeof value.source === "string" &&
    (typeof value.locale === "string" || value.locale === null) &&
    typeof value.createdAt === "string"
  );
}
export async function fetchFoundingMembers(code: string): Promise<FoundingMembersList> {
  const body = await request<{ ok?: unknown; total?: unknown; members?: unknown }>(
    "/api/founding-members",
    {},
    { adminCode: code, fallback: "Could not load the founding-member list" }
  );
  const members: unknown = body?.members;
  if (body?.ok !== true || !Array.isArray(members) || !members.every(isFoundingMemberRow)) {
    throw shapeError("The founding-member list came back empty", body);
  }
  return { total: typeof body.total === "number" ? body.total : members.length, members };
}
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
export function foundingMembersCsv(members: FoundingMemberRow[]): string {
  const lines = ["email,source,locale,created_at"];
  for (const row of members) {
    lines.push([row.email, row.source, row.locale ?? "", row.createdAt].map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
export type MailCampaignStatus = "active" | "completed";
export interface MailCampaign {
  id: number;
  subject: string;
  body: string;
  createdAt: string;
  completedAt: string | null;
  total: number;
  sent: number;
  failed: number;
  pending: number;
  sending: number;
  unsubscribed: number;
  remaining: number;
  status: MailCampaignStatus;
}
export interface MailCampaigns {
  configured: boolean;
  from: string;
  replyTo: string;
  batchSize: number;
  campaigns: MailCampaign[];
}
export interface MailCampaignFailure {
  email: string;
  error: string | null;
  attempts: number;
  updatedAt: string;
}
export interface MailCampaignDetail {
  campaign: MailCampaign;
  failures: MailCampaignFailure[];
}
export interface MailCampaignBatch {
  done: boolean;
  batch: { attempted: number; sent: number; failed: number };
  campaign: MailCampaign;
}
function isMailCampaign(value: unknown): value is MailCampaign {
  if (!isRecord(value)) return false;
  const counts = [value.total, value.sent, value.failed, value.pending, value.sending, value.unsubscribed, value.remaining];
  return (
    typeof value.id === "number" &&
    typeof value.subject === "string" &&
    typeof value.body === "string" &&
    typeof value.createdAt === "string" &&
    (typeof value.completedAt === "string" || value.completedAt === null) &&
    counts.every((count) => typeof count === "number") &&
    (value.status === "active" || value.status === "completed")
  );
}
export async function fetchMailCampaigns(code: string): Promise<MailCampaigns> {
  const body = await request<{
    ok?: unknown;
    configured?: unknown;
    from?: unknown;
    replyTo?: unknown;
    batchSize?: unknown;
    campaigns?: unknown;
  }>("/api/mail/campaigns", {}, { adminCode: code, fallback: "Could not load the email campaigns" });
  const campaigns: unknown = body?.campaigns;
  if (
    body?.ok !== true ||
    typeof body.configured !== "boolean" ||
    typeof body.from !== "string" ||
    typeof body.replyTo !== "string" ||
    typeof body.batchSize !== "number" ||
    !Array.isArray(campaigns) ||
    !campaigns.every(isMailCampaign)
  ) {
    throw shapeError("The email campaigns came back malformed", body);
  }
  return {
    configured: body.configured,
    from: body.from,
    replyTo: body.replyTo,
    batchSize: body.batchSize,
    campaigns,
  };
}
export async function createMailCampaign(
  code: string,
  draft: { subject: string; body: string }
): Promise<MailCampaign> {
  const body = await sendJson<{ ok?: unknown; campaign?: unknown }>(
    "POST",
    "/api/mail/campaigns",
    draft,
    { adminCode: code, fallback: "Could not prepare the email campaign" }
  );
  if (body?.ok !== true || !isMailCampaign(body.campaign)) {
    throw shapeError("The new email campaign came back malformed", body);
  }
  return body.campaign;
}
export async function sendMailCampaignBatch(
  code: string,
  campaignId: number,
  limit?: number
): Promise<MailCampaignBatch> {
  const body = await sendJson<{
    ok?: unknown;
    done?: unknown;
    batch?: { attempted?: unknown; sent?: unknown; failed?: unknown };
    campaign?: unknown;
  }>("POST", `/api/mail/campaigns/${campaignId}/send`, limit === undefined ? {} : { limit }, {
    adminCode: code,
    fallback: "Could not send the email batch",
    timeoutMs: 60_000,
  });
  const batch = body?.batch;
  if (
    body?.ok !== true ||
    typeof body.done !== "boolean" ||
    !isRecord(batch) ||
    typeof batch.attempted !== "number" ||
    typeof batch.sent !== "number" ||
    typeof batch.failed !== "number" ||
    !isMailCampaign(body.campaign)
  ) {
    throw shapeError("The email batch result came back malformed", body);
  }
  return {
    done: body.done,
    batch: { attempted: batch.attempted, sent: batch.sent, failed: batch.failed },
    campaign: body.campaign,
  };
}
export async function retryMailCampaign(code: string, campaignId: number): Promise<MailCampaign> {
  const body = await sendJson<{ ok?: unknown; retried?: unknown; campaign?: unknown }>(
    "POST",
    `/api/mail/campaigns/${campaignId}/retry`,
    {},
    { adminCode: code, fallback: "Could not reset the failed emails" }
  );
  if (body?.ok !== true || !isMailCampaign(body.campaign)) {
    throw shapeError("The retried email campaign came back malformed", body);
  }
  return body.campaign;
}
export async function fetchMailCampaign(code: string, campaignId: number): Promise<MailCampaignDetail> {
  const body = await request<{ ok?: unknown; campaign?: unknown; failures?: unknown }>(
    `/api/mail/campaigns/${campaignId}`,
    {},
    { adminCode: code, fallback: "Could not load the email campaign" }
  );
  const failures: unknown = body?.failures;
  if (
    body?.ok !== true ||
    !isMailCampaign(body.campaign) ||
    !Array.isArray(failures) ||
    !failures.every(
      (row) =>
        isRecord(row) &&
        typeof row.email === "string" &&
        (typeof row.error === "string" || row.error === null) &&
        typeof row.attempts === "number" &&
        typeof row.updatedAt === "string"
    )
  ) {
    throw shapeError("The email campaign details came back malformed", body);
  }
  return { campaign: body.campaign, failures: failures as MailCampaignFailure[] };
}
