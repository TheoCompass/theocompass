import { adminGate } from "./roadmap";
export const FOUNDING_MEMBER_SOURCES = ["home", "results"] as const;
export type FoundingMemberSource = (typeof FOUNDING_MEMBER_SOURCES)[number];
type FoundingMembersEnv = {
  DB: D1Database;
  ADMIN_CODE?: string;
};
const EMAIL_MAX = 254;
const EMAIL_LOCAL_MAX = 64;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
function jsonError(error: string, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify({ error }), { status, headers });
}
function isSource(value: unknown): value is FoundingMemberSource {
  return (
    typeof value === "string" &&
    (FOUNDING_MEMBER_SOURCES as readonly string[]).includes(value)
  );
}
export function normalizeFoundingEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > EMAIL_MAX) return null;
  const at = email.indexOf("@");
  if (at <= 0 || at !== email.lastIndexOf("@")) return null;
  const local = email.slice(0, at);
  if (local.length > EMAIL_LOCAL_MAX) return null;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (!EMAIL_PATTERN.test(email)) return null;
  return email;
}
function normalizeLocale(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const locale = raw.trim();
  return locale.length <= 16 && LOCALE_PATTERN.test(locale) ? locale : null;
}
interface Signup {
  email: string;
  source: FoundingMemberSource;
}
type ParseResult = { ok: true; value: Signup | null } | { ok: false; error: string };
function parseSignup(body: unknown): ParseResult {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Expected a JSON object." };
  }
  const input = body as Record<string, unknown>;
  if (typeof input.website === "string" && input.website.trim() !== "") {
    return { ok: true, value: null };
  }
  const email = normalizeFoundingEmail(input.email);
  if (email === null) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (!isSource(input.source)) {
    return { ok: false, error: "Unknown signup source." };
  }
  return { ok: true, value: { email, source: input.source } };
}
export async function handlePostFoundingMember(
  request: Request,
  env: FoundingMembersEnv,
  headers: HeadersInit
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  const parsed = parseSignup(body);
  if (!parsed.ok) {
    return jsonError(parsed.error, 400, headers);
  }
  if (parsed.value === null) {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }
  const { email, source } = parsed.value;
  const locale = normalizeLocale((body as Record<string, unknown>).locale);
  await env.DB.prepare(
    `INSERT INTO founding_members (email, source, locale)
     VALUES (?, ?, ?)
     ON CONFLICT(email) DO NOTHING`
  )
    .bind(email, source, locale)
    .run();
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}
interface FoundingMemberRow {
  id: number;
  email: string;
  source: string;
  locale: string | null;
  createdAt: string;
}
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
export async function handleGetFoundingMembers(
  request: Request,
  env: FoundingMembersEnv,
  headers: HeadersInit
): Promise<Response> {
  const denied = adminGate(request, env, headers);
  if (denied) return denied;
  const result = await env.DB.prepare(
    `SELECT id, email, source, locale, created_at AS createdAt
     FROM founding_members
     ORDER BY created_at ASC, id ASC`
  ).all<FoundingMemberRow>();
  const rows = result.results ?? [];
  if (new URL(request.url).searchParams.get("format")?.toLowerCase() === "csv") {
    const lines = ["email,source,locale,created_at"];
    for (const row of rows) {
      lines.push(
        [row.email, row.source, row.locale ?? "", row.createdAt].map(csvCell).join(",")
      );
    }
    const csvHeaders = new Headers(headers);
    csvHeaders.set("Content-Type", "text/csv; charset=utf-8");
    csvHeaders.set("Content-Disposition", 'attachment; filename="theocompass-founding-members.csv"');
    return new Response(lines.join("\r\n") + "\r\n", { status: 200, headers: csvHeaders });
  }
  return new Response(JSON.stringify({ ok: true, total: rows.length, members: rows }), {
    status: 200,
    headers,
  });
}
