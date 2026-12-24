export const D1_LIMIT_CODE = "D1_LIMIT_REACHED";
export const D1_LIMIT_HEADING = "TheoCompass is paused for today";
export type D1QuotaScope = "read" | "write";
export interface D1LimitDetails {
  scope: D1QuotaScope;
  resetAt: Date | null;
  retryAfterSeconds: number | null;
}
export class D1LimitError extends Error {
  readonly scope: D1QuotaScope;
  readonly resetAt: Date | null;
  readonly retryAfterSeconds: number | null;
  constructor(details: D1LimitDetails) {
    super("TheoCompass has used its free daily database allowance.");
    this.name = "D1LimitError";
    this.scope = details.scope;
    this.resetAt = details.resetAt;
    this.retryAfterSeconds = details.retryAfterSeconds;
  }
}
export function isD1LimitError(error: unknown): error is D1LimitError {
  return error instanceof D1LimitError;
}
function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.round((date - Date.now()) / 1000));
}
function parseDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
export function d1LimitErrorFromBody(
  body: unknown,
  retryAfterHeader: string | null = null
): D1LimitError | null {
  if (!body || typeof body !== "object") return null;
  const payload = body as { code?: unknown; scope?: unknown; resetAt?: unknown };
  if (payload.code !== D1_LIMIT_CODE) return null;
  return new D1LimitError({
    scope: payload.scope === "write" ? "write" : "read",
    resetAt: parseDate(payload.resetAt),
    retryAfterSeconds: parseRetryAfter(retryAfterHeader),
  });
}
function nextUtcMidnight(now: Date): Date {
  const reset = new Date(now.getTime());
  reset.setUTCHours(24, 0, 0, 0);
  return reset;
}
export function d1LimitResetLabel(resetAt: Date | null, now: Date = new Date()): string {
  const target = resetAt ?? nextUtcMidnight(now);
  const local = target.toLocaleString(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const utc = target.toLocaleString(undefined, {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${local} (${utc} UTC)`;
}
export function d1LimitMessage(error: D1LimitError, now: Date = new Date()): string {
  const resetsAt = d1LimitResetLabel(error.resetAt, now);
  return error.scope === "write"
    ? `The free daily database allowance for saving is used up, so new answers cannot be stored right now. It resets at ${resetsAt}.`
    : `The free daily database allowance for this site is used up, so nothing can be loaded right now. It resets at ${resetsAt}.`;
}
export const D1_LIMIT_QUIZ_NOTE =
  "Your answers are saved in this browser, so nothing is lost — come back after the reset and the quiz picks up where you stopped.";
