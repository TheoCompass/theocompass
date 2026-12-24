import { ApiError, request } from "./http.ts";
import type { RequestOptions } from "./http.ts";
export function shapeError(message: string, body: unknown): ApiError {
  return new ApiError(message, "malformed", { status: 200, body });
}
export function sendJson<T>(
  method: "POST" | "PATCH",
  path: string,
  payload: unknown,
  options: RequestOptions = {}
): Promise<T> {
  return request<T>(
    path,
    { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    options
  );
}
export async function fetchWrappedData<T>(
  path: string,
  options: RequestOptions,
  emptyMessage: string
): Promise<T> {
  const body = await request<{ data?: T }>(path, {}, options);
  if (!body.data) throw shapeError(emptyMessage, body);
  return body.data;
}
export function rethrowNotFound(error: unknown, message: string): never {
  if (error instanceof ApiError && error.status === 404) {
    throw new ApiError(message, "http", { status: 404, body: error.body });
  }
  throw error;
}
export async function postRecordedOutcome(
  path: string,
  payload: unknown,
  fallback: string
): Promise<"recorded" | "duplicate" | "failed"> {
  try {
    const body = await sendJson<{ data?: { recorded?: unknown } }>("POST", path, payload, {
      fallback,
    });
    if (typeof body.data?.recorded !== "boolean") return "failed";
    return body.data.recorded ? "recorded" : "duplicate";
  } catch {
    return "failed";
  }
}
