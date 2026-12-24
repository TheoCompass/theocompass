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
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number | null;
  readonly body: unknown;
  constructor(message: string, code: ApiErrorCode, details: ApiErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.name = "ApiError";
    this.code = code;
    this.status = details.status ?? null;
    this.body = details.body ?? null;
  }
}
export class CodeRefusedError extends ApiError {
  constructor(body: unknown = null, status = 401) {
    super(CODE_REFUSED_MESSAGE, "code_refused", { status, body });
    this.name = "CodeRefusedError";
  }
}
export interface RequestOptions {
  adminCode?: string;
  timeoutMs?: number;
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
export function isCodeRefused(error: unknown): error is CodeRefusedError {
  return error instanceof ApiError && error.code === "code_refused";
}
export function isNetworkError(error: unknown): error is ApiError {
  return error instanceof ApiError && (error.code === "network" || error.code === "timeout");
}
