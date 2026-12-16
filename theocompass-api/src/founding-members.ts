import { adminGate } from "./roadmap";

/**
 * Founding-member signup list.
 *
 *   POST /api/founding-members        join the list (public, idempotent)
 *   GET  /api/founding-members        read the list (moderator code)
 *   GET  /api/founding-members?format=csv   export it for a mailing provider
 *
 * This is demand capture, not a mailing system: nothing is sent from here and
 * there is no confirmation step yet. The row is the email address, the form it
 * came from and the page language -- no IP, no user agent, no cookie, and no
 * link to quiz answers. A second signup of the same address is a no-op, and the
 * response is the same success shape either way, so the endpoint cannot be used
 * to test whether an address is already on the list.
 *
 * The public endpoint has no Turnstile and no per-IP counter on purpose; the
 * form carries a honeypot field instead, and anything non-empty there is
 * answered with the same success shape without being stored.
 */

export const FOUNDING_MEMBER_SOURCES = ["home", "results"] as const;
export type FoundingMemberSource = (typeof FOUNDING_MEMBER_SOURCES)[number];

type FoundingMembersEnv = {
  DB: D1Database;
  ADMIN_CODE?: string;
};

/** RFC 5321's path limit; the local part has its own 64-character cap. */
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

/**
 * Trim, lowercase and check one address. Lowercasing the whole address is
 * right for this list even though the local part is formally case-sensitive:
 * it makes "Ada@Example.com" and "ada@example.com" one row, which is what the
 * reader expects when they sign up twice.
 */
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

/** A short locale tag ("en", "zh-Hans"); anything else is dropped, not rejected. */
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

/** `value: null` is a honeypot hit: answer success, store nothing. */
function parseSignup(body: unknown): ParseResult {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Expected a JSON object." };
  }
  const input = body as Record<string, unknown>;

  // Honeypot: a hidden field only a script fills in. Checked before the real
  // fields so a bot gets no validation hints at all.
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
    // Honeypot hit.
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

  // Whether the row was new or already there, the caller sees the same thing.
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

/**
 * The moderator list, oldest first so it reads like the signup log it is.
 * `format=csv` exists so the list can go straight into a mailing provider
 * without a manual export step.
 */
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
    // Headers (not an object spread): the shared CORS bundle already sets a
    // Content-Type of application/json, and a second spelling would append a
    // second value instead of replacing it.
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
