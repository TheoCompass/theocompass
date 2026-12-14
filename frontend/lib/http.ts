/**
 * One transport for every call to the TheoCompass API.
 *
 * Before this module each feature hand-rolled its own fetch: five copies of
 * "send the code, read `error`, parse the body", only one of which had a
 * timeout, and four spellings of "that code is no longer accepted". Here the
 * shared parts live once:
 *
 *  - the base URL comes from {@link getApiUrl} and nowhere else;
 *  - every request has a deadline (10 s unless the caller asks otherwise);
 *  - the body is parsed exactly once, and a failure carries its HTTP status and
 *    parsed body so feature code can map validation findings or a message
 *    without re-reading the response;
 *  - the daily D1 quota error is thrown as the same `D1LimitError` the screens
 *    already explain, never wrapped;
 *  - a moderator 401 is a `CodeRefusedError`, so callers catch a type instead
 *    of comparing message strings.
 *
 * `ApiError` is a plain `Error` subclass so existing `err instanceof Error`
 * checks keep working.
 */

import { getApiUrl } from "./api-base.ts";
import { d1LimitErrorFromBody } from "./d1-limit.ts";

export const CODE_REFUSED_MESSAGE = "That code is no longer accepted.";
export const DEFAULT_TIMEOUT_MS = 10_000;

export type ApiErrorCode = "network" | "timeout" | "http" | "malformed" | "code_refused";

interface ApiErrorDetails {
  status?: number | null;
  body?: unknown;
  cause?: unknown;
}

/** A failed API call, classified by what actually went wrong. */
export class ApiError extends Error {
  /** What kind of failure this is: the transport, the HTTP status, or the body. */
  readonly code: ApiErrorCode;
  /** The HTTP status, or null when no response arrived. */
  readonly status: number | null;
  /** The parsed response body, or null when there was none (or it was not JSON). */
  readonly body: unknown;

  constructor(message: string, code: ApiErrorCode, details: ApiErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.name = "ApiError";
    this.code = code;
    this.status = details.status ?? null;
    this.body = details.body ?? null;
  }
}

/** The moderator code was refused (HTTP 401 on an admin call). */
export class CodeRefusedError extends ApiError {
  constructor(body: unknown = null, status = 401) {
    super(CODE_REFUSED_MESSAGE, "code_refused", { status, body });
    this.name = "CodeRefusedError";
  }
}

export interface RequestOptions {
  /**
   * Moderator code, sent as `X-Admin-Code`. When present a 401 becomes a
   * `CodeRefusedError`; other callers keep ordinary HTTP errors.
   */
  adminCode?: string;
  /** Abort the request after this many milliseconds. Defaults to 10 s. */
  timeoutMs?: number;
  /** What was being attempted; used when the response carries no `error` text. */
  fallback?: string;
}

function errorText(body: unknown): string | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const message = (body as { error?: unknown }).error;
  return typeof message === "string" && message !== "" ? message : null;
}

function isAbortSignal(value: AbortSignal | null | undefined): value is AbortSignal {
  return value !== null && value !== undefined;
}

/**
 * Calls the API and returns the parsed JSON body.
 *
 * `T` is what the caller expects; the response is not shape-checked here. The
 * quiz result path validates it with the guards in `lib/guards.ts`, because
 * rendering a half-shaped result is worse than showing an error.
 *
 * A caller-provided `signal` aborts with its own error unchanged; the request's
 * own deadline aborts with an `ApiError` whose code is `"timeout"`.
 */
export async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {}
): Promise<T> {
  const url = `${getApiUrl()}${path}`;
  const fallback = options.fallback ?? "The request failed";

  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (options.adminCode !== undefined) headers.set("X-Admin-Code", options.adminCode);
  if (init.body !== undefined && init.body !== null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const callerSignal = isAbortSignal(init.signal) ? init.signal : undefined;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;

  const timedOut = () => !callerSignal?.aborted && timeoutSignal.aborted;

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers, signal });
  } catch (error) {
    if (callerSignal?.aborted) throw error;
    if (timedOut()) {
      throw new ApiError(`${fallback}: the request timed out after ${timeoutMs} ms.`, "timeout", {
        cause: error,
      });
    }
    throw new ApiError(`${fallback}: the server could not be reached.`, "network", { cause: error });
  }

  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    if (callerSignal?.aborted) throw error;
    if (timedOut()) {
      throw new ApiError(`${fallback}: the request timed out after ${timeoutMs} ms.`, "timeout", {
        cause: error,
      });
    }
    throw new ApiError(`${fallback}: the response could not be read.`, "network", { cause: error });
  }

  let parsed = false;
  let body: unknown = null;
  if (text !== "") {
    try {
      body = JSON.parse(text) as unknown;
      parsed = true;
    } catch {
      parsed = false;
    }
  }

  // The quota failure is checked before the status: its body carries the facts
  // the screens need (`scope`, `resetAt`), and a 503 without that code is just
  // an ordinary server error.
  const quota = d1LimitErrorFromBody(body, response.headers.get("Retry-After"));
  if (quota) throw quota;

  if (options.adminCode !== undefined && response.status === 401) {
    throw new CodeRefusedError(body, response.status);
  }

  if (!response.ok) {
    const message = errorText(body) ?? `${fallback} (HTTP ${response.status})`;
    throw new ApiError(message, "http", { status: response.status, body: parsed ? body : null });
  }

  if (!parsed) {
    throw new ApiError(
      text === "" ? "The response was empty." : "The server's response could not be read.",
      "malformed",
      { status: response.status, body: null }
    );
  }

  if (body === null) {
    throw new ApiError("The response was empty.", "malformed", { status: response.status, body: null });
  }

  return body as T;
}

/** True when the moderator code was refused, whatever path threw it. */
export function isCodeRefused(error: unknown): error is CodeRefusedError {
  return error instanceof ApiError && error.code === "code_refused";
}

/** True when no usable HTTP response arrived (offline, DNS, timeout). */
export function isNetworkError(error: unknown): error is ApiError {
  return error instanceof ApiError && (error.code === "network" || error.code === "timeout");
}
