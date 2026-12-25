import type { Env } from "./api-types";
import { jsonError, methodNotAllowed } from "./http";
import { adminGate } from "./roadmap";

export const DEFAULT_BROADCAST_FROM = "TheoCompass <updates@theocompass.com>";
export const DEFAULT_BROADCAST_REPLY_TO = "theocompass.project@gmail.com";

const SUBJECT_MAX = 200;
const BODY_MAX = 20_000;
const BATCH_DEFAULT = 20;
const BATCH_MAX = 50;
const ERROR_MAX = 500;
const MAIL_CAMPAIGNS_PATH = "/api/mail/campaigns";

type MailEnv = Pick<
  Env,
  | "DB"
  | "ADMIN_CODE"
  | "BROADCAST_EMAIL"
  | "BROADCAST_FROM"
  | "BROADCAST_REPLY_TO"
  | "MAIL_UNSUBSCRIBE_SECRET"
>;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function linkifyHtml(escaped: string): string {
  return escaped.replace(/https?:\/\/[^\s<]+/g, (match) => {
    const trailing = match.match(/[.,;:!?)]+$/)?.[0] ?? "";
    const url = trailing ? match.slice(0, -trailing.length) : match;
    return `<a href="${url}" style="color:#9a3412;text-decoration:underline;">${url}</a>${trailing}`;
  });
}

export function renderEmailText(body: string, unsubscribeUrl: string): string {
  return [
    body.replace(/\r\n/g, "\n").trimEnd(),
    "",
    "---",
    "You are receiving this email because you joined TheoCompass as a founding member.",
    `Unsubscribe: ${unsubscribeUrl}`,
    "",
  ].join("\n");
}

export function renderEmailHtml(body: string, unsubscribeUrl: string): string {
  const paragraphs = body
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(
      (part) =>
        `<p style="margin:0 0 16px;line-height:1.6;">${linkifyHtml(escapeHtml(part)).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>',
    '<body style="margin:0;padding:32px 16px;background:#f7f3ec;color:#1c1917;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;">',
    '<div style="max-width:560px;margin:0 auto;">',
    '<p style="margin:0 0 20px;font-size:13px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#b45309;">TheoCompass</p>',
    `<div style="background:#ffffff;border:1px solid #e7dfd2;border-radius:12px;padding:28px;font-size:16px;color:#1c1917;">${paragraphs || ""}</div>`,
    `<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#78716c;">You are receiving this email because you joined TheoCompass as a founding member.<br>No longer want these updates? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#9a3412;text-decoration:underline;">Unsubscribe</a>.</p>`,
    "</div></body></html>",
  ].join("");
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function unsubscribeSecret(env: MailEnv): string {
  return env.MAIL_UNSUBSCRIBE_SECRET?.trim() || env.ADMIN_CODE?.trim() || "";
}

async function unsubscribeToken(
  secret: string,
  campaignId: number,
  memberId: number,
): Promise<string> {
  return hmacHex(secret, `unsubscribe:v1:${campaignId}:${memberId}`);
}

interface CampaignRow {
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
}

export interface CampaignView extends CampaignRow {
  remaining: number;
  status: "active" | "completed";
}

function toCampaignView(row: CampaignRow): CampaignView {
  const remaining = row.pending + row.sending;
  return { ...row, remaining, status: remaining > 0 ? "active" : "completed" };
}

const CAMPAIGN_SELECT = `
  SELECT c.id, c.subject, c.body, c.created_at AS createdAt, c.completed_at AS completedAt,
    COUNT(r.founding_member_id) AS total,
    COALESCE(SUM(CASE WHEN r.status = 'sent' THEN 1 ELSE 0 END), 0) AS sent,
    COALESCE(SUM(CASE WHEN r.status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
    COALESCE(SUM(CASE WHEN r.status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
    COALESCE(SUM(CASE WHEN r.status = 'sending' THEN 1 ELSE 0 END), 0) AS sending,
    COALESCE(SUM(CASE WHEN r.status = 'unsubscribed' THEN 1 ELSE 0 END), 0) AS unsubscribed
  FROM mail_campaigns c
  LEFT JOIN mail_campaign_recipients r ON r.campaign_id = c.id
`;

async function getCampaignView(env: MailEnv, campaignId: number): Promise<CampaignView | null> {
  const row = await env.DB.prepare(`${CAMPAIGN_SELECT} WHERE c.id = ? GROUP BY c.id`)
    .bind(campaignId)
    .first<CampaignRow>();
  return row ? toCampaignView(row) : null;
}

async function listCampaignViews(env: MailEnv): Promise<CampaignView[]> {
  const result = await env.DB.prepare(`${CAMPAIGN_SELECT} GROUP BY c.id ORDER BY c.id DESC`).all<CampaignRow>();
  return (result.results ?? []).map(toCampaignView);
}

function mailerConfig(env: MailEnv) {
  return {
    configured: Boolean(env.BROADCAST_EMAIL),
    from: env.BROADCAST_FROM?.trim() || DEFAULT_BROADCAST_FROM,
    replyTo: env.BROADCAST_REPLY_TO?.trim() || DEFAULT_BROADCAST_REPLY_TO,
    batchSize: BATCH_DEFAULT,
  };
}

export async function handleMailRoutes(
  request: Request,
  env: MailEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response | null> {
  if (url.pathname !== MAIL_CAMPAIGNS_PATH && !url.pathname.startsWith(`${MAIL_CAMPAIGNS_PATH}/`)) {
    return null;
  }
  const denied = adminGate(request, env, headers);
  if (denied) return denied;

  if (url.pathname === MAIL_CAMPAIGNS_PATH) {
    if (request.method === "GET") {
      const campaigns = await listCampaignViews(env);
      return new Response(
        JSON.stringify({ ok: true, ...mailerConfig(env), campaigns }),
        { status: 200, headers },
      );
    }
    if (request.method === "POST") {
      return await handleCreateCampaign(request, env, headers);
    }
    return methodNotAllowed(headers);
  }

  const match = /^\/api\/mail\/campaigns\/(\d+)(?:\/(send|retry))?$/.exec(url.pathname);
  if (!match) return jsonError("Not found.", 404, headers);
  const campaignId = Number(match[1]);
  const action = match[2];

  if (!action) {
    if (request.method !== "GET") return methodNotAllowed(headers);
    const campaign = await getCampaignView(env, campaignId);
    if (!campaign) return jsonError("Campaign not found.", 404, headers);
    const failures = await env.DB.prepare(
      `SELECT email, error, attempts, updated_at AS updatedAt
       FROM mail_campaign_recipients
       WHERE campaign_id = ? AND status = 'failed'
       ORDER BY founding_member_id ASC`,
    )
      .bind(campaignId)
      .all<{ email: string; error: string | null; attempts: number; updatedAt: string }>();
    return new Response(
      JSON.stringify({ ok: true, campaign, failures: failures.results ?? [] }),
      { status: 200, headers },
    );
  }

  if (request.method !== "POST") return methodNotAllowed(headers);
  if (action === "send") return await handleSendCampaign(request, env, headers, campaignId);
  return await handleRetryCampaign(env, headers, campaignId);
}

async function handleCreateCampaign(
  request: Request,
  env: MailEnv,
  headers: HeadersInit,
): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonError("Expected a JSON object.", 400, headers);
  }
  const input = payload as Record<string, unknown>;
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const body = typeof input.body === "string" ? input.body.replace(/\r\n/g, "\n").trim() : "";
  if (subject.length === 0) return jsonError("Subject is required.", 400, headers);
  if (subject.length > SUBJECT_MAX || /[\r\n]/.test(subject)) {
    return jsonError(`Subject must be a single line of at most ${SUBJECT_MAX} characters.`, 400, headers);
  }
  if (body.length === 0) return jsonError("Message body is required.", 400, headers);
  if (body.length > BODY_MAX) {
    return jsonError(`Message body must be at most ${BODY_MAX} characters.`, 400, headers);
  }

  const inserted = await env.DB.prepare(
    `INSERT INTO mail_campaigns (subject, body) VALUES (?, ?)`,
  )
    .bind(subject, body)
    .run();
  const campaignId = Number(inserted.meta.last_row_id);
  await env.DB.prepare(
    `INSERT INTO mail_campaign_recipients (campaign_id, founding_member_id, email)
     SELECT ?, id, lower(email) FROM founding_members
     WHERE lower(email) NOT IN (SELECT email FROM mail_unsubscribes)
     ORDER BY id ASC`,
  )
    .bind(campaignId)
    .run();

  const campaign = await getCampaignView(env, campaignId);
  return new Response(JSON.stringify({ ok: true, campaign }), { status: 201, headers });
}

async function handleSendCampaign(
  request: Request,
  env: MailEnv,
  headers: HeadersInit,
  campaignId: number,
): Promise<Response> {
  const campaign = await getCampaignView(env, campaignId);
  if (!campaign) return jsonError("Campaign not found.", 404, headers);
  if (!env.BROADCAST_EMAIL) {
    return jsonError("Email sending is not configured on this worker (missing BROADCAST_EMAIL binding).", 503, headers);
  }
  const secret = unsubscribeSecret(env);
  if (!secret) {
    return jsonError("Email sending is not configured on this worker (missing unsubscribe secret).", 503, headers);
  }

  let limit = BATCH_DEFAULT;
  const raw = await request.text();
  if (raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as { limit?: unknown } | null;
      if (parsed && typeof parsed.limit === "number" && Number.isFinite(parsed.limit)) {
        limit = Math.floor(parsed.limit);
      }
    } catch {
      return jsonError("Expected a JSON body.", 400, headers);
    }
  }
  limit = Math.max(1, Math.min(BATCH_MAX, limit));

  // Someone may have unsubscribed since the snapshot was taken.
  await env.DB.prepare(
    `UPDATE mail_campaign_recipients SET status = 'unsubscribed', updated_at = datetime('now')
     WHERE campaign_id = ? AND status = 'pending' AND email IN (SELECT email FROM mail_unsubscribes)`,
  )
    .bind(campaignId)
    .run();

  // Claim the next slice in one statement so overlapping requests cannot both
  // pick the same recipient. A row left in 'sending' means the worker died
  // mid-call; it is deliberately not retried automatically because that message
  // may already have been delivered.
  const claimed = await env.DB.prepare(
    `UPDATE mail_campaign_recipients
     SET status = 'sending', attempts = attempts + 1, updated_at = datetime('now')
     WHERE campaign_id = ? AND status = 'pending'
       AND founding_member_id IN (
         SELECT founding_member_id FROM mail_campaign_recipients
         WHERE campaign_id = ? AND status = 'pending'
         ORDER BY founding_member_id ASC LIMIT ?
       )
     RETURNING founding_member_id AS memberId, email`,
  )
    .bind(campaignId, campaignId, limit)
    .all<{ memberId: number; email: string }>();
  const rows = [...(claimed.results ?? [])].sort((a, b) => a.memberId - b.memberId);

  const from = env.BROADCAST_FROM?.trim() || DEFAULT_BROADCAST_FROM;
  const replyTo = env.BROADCAST_REPLY_TO?.trim() || DEFAULT_BROADCAST_REPLY_TO;
  const origin = new URL(request.url).origin;
  let sentCount = 0;
  let failedCount = 0;

  for (const row of rows) {
    const token = await unsubscribeToken(secret, campaignId, row.memberId);
    const unsubscribeUrl = `${origin}/unsubscribe?c=${campaignId}&m=${row.memberId}&t=${token}`;
    try {
      const result = await env.BROADCAST_EMAIL.send({
        from,
        to: row.email,
        subject: campaign.subject,
        replyTo,
        headers: {
          "List-Unsubscribe": `<${unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        text: renderEmailText(campaign.body, unsubscribeUrl),
        html: renderEmailHtml(campaign.body, unsubscribeUrl),
      });
      await env.DB.prepare(
        `UPDATE mail_campaign_recipients
         SET status = 'sent', message_id = ?, error = NULL, updated_at = datetime('now')
         WHERE campaign_id = ? AND founding_member_id = ? AND status = 'sending'`,
      )
        .bind(result?.messageId ?? null, campaignId, row.memberId)
        .run();
      sentCount += 1;
    } catch (error) {
      const message =
        (error instanceof Error ? error.message : String(error)).slice(0, ERROR_MAX) || "Send failed.";
      await env.DB.prepare(
        `UPDATE mail_campaign_recipients
         SET status = 'failed', error = ?, updated_at = datetime('now')
         WHERE campaign_id = ? AND founding_member_id = ? AND status = 'sending'`,
      )
        .bind(message, campaignId, row.memberId)
        .run();
      failedCount += 1;
    }
  }

  let summary = await getCampaignView(env, campaignId);
  if (summary && summary.remaining === 0) {
    await env.DB.prepare(
      `UPDATE mail_campaigns SET completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?`,
    )
      .bind(campaignId)
      .run();
    summary = await getCampaignView(env, campaignId);
  }
  return new Response(
    JSON.stringify({
      ok: true,
      done: summary ? summary.remaining === 0 : true,
      batch: { attempted: rows.length, sent: sentCount, failed: failedCount },
      campaign: summary,
    }),
    { status: 200, headers },
  );
}

async function handleRetryCampaign(
  env: MailEnv,
  headers: HeadersInit,
  campaignId: number,
): Promise<Response> {
  const campaign = await getCampaignView(env, campaignId);
  if (!campaign) return jsonError("Campaign not found.", 404, headers);
  const reset = await env.DB.prepare(
    `UPDATE mail_campaign_recipients SET status = 'pending', error = NULL, updated_at = datetime('now')
     WHERE campaign_id = ? AND status = 'failed'`,
  )
    .bind(campaignId)
    .run();
  await env.DB.prepare(`UPDATE mail_campaigns SET completed_at = NULL WHERE id = ?`)
    .bind(campaignId)
    .run();
  const updated = await getCampaignView(env, campaignId);
  return new Response(
    JSON.stringify({ ok: true, retried: reset.meta.changes ?? 0, campaign: updated }),
    { status: 200, headers },
  );
}

function htmlPage(title: string, inner: string, status = 200): Response {
  const document = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${escapeHtml(title)} · TheoCompass</title>`,
    "</head>",
    "<body style=\"margin:0;padding:48px 20px;background:#f7f3ec;color:#1c1917;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;\">",
    '<main style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e7dfd2;border-radius:12px;padding:32px;">',
    '<p style="margin:0 0 20px;font-size:13px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#b45309;">TheoCompass</p>',
    `<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;">${escapeHtml(title)}</h1>`,
    inner,
    "</main>",
    "</body>",
    "</html>",
  ].join("");
  return new Response(document, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#44403c;">${text}</p>`;
}

function invalidLinkPage(): Response {
  return htmlPage(
    "This link isn't valid",
    paragraph(
      "The unsubscribe link is incomplete or invalid. If you keep receiving emails you don't want, reply to one of them and we'll remove you.",
    ),
    400,
  );
}

interface UnsubscribeRow {
  email: string;
  status: string;
  subject: string;
}

export async function handleUnsubscribe(
  request: Request,
  env: MailEnv,
  url: URL,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return htmlPage("Method not allowed", paragraph("Use the unsubscribe link from the email."), 405);
  }

  let cRaw = url.searchParams.get("c");
  let mRaw = url.searchParams.get("m");
  let token = url.searchParams.get("t") ?? "";
  if (request.method === "POST" && (!cRaw || !mRaw || !token)) {
    try {
      const form = await request.formData();
      cRaw = cRaw ?? (typeof form.get("c") === "string" ? (form.get("c") as string) : null);
      mRaw = mRaw ?? (typeof form.get("m") === "string" ? (form.get("m") as string) : null);
      token = token || (typeof form.get("t") === "string" ? (form.get("t") as string) : "");
    } catch {
      // Fall through to validation with whatever query parameters exist.
    }
  }

  const campaignId = Number(cRaw);
  const memberId = Number(mRaw);
  const secret = unsubscribeSecret(env);
  if (
    !secret ||
    !Number.isInteger(campaignId) ||
    campaignId < 1 ||
    !Number.isInteger(memberId) ||
    memberId < 1 ||
    !/^[0-9a-f]{64}$/.test(token)
  ) {
    return invalidLinkPage();
  }
  const expected = await unsubscribeToken(secret, campaignId, memberId);
  if (!safeEqual(token, expected)) return invalidLinkPage();

  const row = await env.DB.prepare(
    `SELECT r.email AS email, r.status AS status, c.subject AS subject
     FROM mail_campaign_recipients r
     JOIN mail_campaigns c ON c.id = r.campaign_id
     WHERE r.campaign_id = ? AND r.founding_member_id = ?`,
  )
    .bind(campaignId, memberId)
    .first<UnsubscribeRow>();
  if (!row) return invalidLinkPage();

  const existing = await env.DB.prepare(`SELECT 1 AS found FROM mail_unsubscribes WHERE email = ?`)
    .bind(row.email)
    .first<{ found: number }>();

  if (request.method === "GET") {
    if (existing) {
      return htmlPage(
        "You're already unsubscribed",
        paragraph(`We won't send future TheoCompass updates to <strong>${escapeHtml(row.email)}</strong>.`),
      );
    }
    const inner = [
      paragraph(
        `Stop sending TheoCompass update emails to <strong>${escapeHtml(row.email)}</strong>?`,
      ),
      `<form method="post" action="/unsubscribe">`,
      `<input type="hidden" name="c" value="${campaignId}">`,
      `<input type="hidden" name="m" value="${memberId}">`,
      `<input type="hidden" name="t" value="${escapeHtml(token)}">`,
      '<button type="submit" style="appearance:none;border:0;border-radius:8px;background:#1c1917;color:#ffffff;font-size:15px;font-weight:600;padding:12px 20px;cursor:pointer;">Unsubscribe</button>',
      "</form>",
    ].join("");
    return htmlPage("Unsubscribe from TheoCompass updates?", inner);
  }

  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO mail_unsubscribes (email, campaign_id) VALUES (?, ?) ON CONFLICT(email) DO NOTHING`,
    )
      .bind(row.email, campaignId)
      .run();
    await env.DB.prepare(
      `UPDATE mail_campaign_recipients SET status = 'unsubscribed', updated_at = datetime('now')
       WHERE email = ? AND status = 'pending'`,
    )
      .bind(row.email)
      .run();
  }
  return htmlPage(
    "You've been unsubscribed",
    paragraph(`We won't send future TheoCompass updates to <strong>${escapeHtml(row.email)}</strong>.`),
  );
}
