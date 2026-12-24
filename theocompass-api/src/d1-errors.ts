export type D1QuotaScope = "read" | "write";
const READ_LIMIT_FRAGMENT = "daily row read limit";
const WRITE_LIMIT_FRAGMENT = "daily row write limit";
function messageOf(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message || null;
  if (value && typeof value === "object") {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return null;
}
function errorTexts(error: unknown): string[] {
  const texts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && !seen.has(current) && texts.length < 4) {
    seen.add(current);
    const message = messageOf(current);
    if (message) texts.push(message);
    current = (current as { cause?: unknown }).cause;
  }
  if (typeof error === "object" && error !== null) {
    const text = String(error);
    if (text && !texts.includes(text)) texts.push(text);
  }
  return texts;
}
export function d1QuotaScope(error: unknown): D1QuotaScope | null {
  for (const text of errorTexts(error)) {
    const haystack = text.toLowerCase();
    if (haystack.includes(READ_LIMIT_FRAGMENT)) return "read";
    if (haystack.includes(WRITE_LIMIT_FRAGMENT)) return "write";
  }
  return null;
}
export function nextUtcMidnight(now: Date = new Date()): Date {
  const reset = new Date(now.getTime());
  reset.setUTCHours(24, 0, 0, 0);
  return reset;
}
export function secondsUntil(target: Date, now: Date = new Date()): number {
  return Math.max(60, Math.ceil((target.getTime() - now.getTime()) / 1000));
}
export function d1QuotaResponse(
  scope: D1QuotaScope,
  headers: Record<string, string>,
  now: Date = new Date()
): Response {
  const resetAt = nextUtcMidnight(now);
  return new Response(
    JSON.stringify({
      error: `D1 free tier daily row ${scope} limit reached`,
      code: "D1_LIMIT_REACHED",
      scope,
      resetAt: resetAt.toISOString(),
    }),
    {
      status: 503,
      headers: {
        ...headers,
        "Cache-Control": "no-store",
        "Retry-After": String(secondsUntil(resetAt, now)),
      },
    }
  );
}
