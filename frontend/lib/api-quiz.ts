import type {
  Question,
  UserResponse,
  CalculateResponse,
  DevProfileResponse,
  CoordinateRow,
  FamilyMetaRow,
} from "./api-types";
import { ApiError, request } from "./http.ts";
import {
  isCalculateResponse,
  isCoordinateRowList,
  isDevProfile,
  isFamilyMetaRowList,
  isQuestionList,
  isRecord,
} from "./guards.ts";
import { shapeError } from "./api-shape.ts";
export async function fetchQuestions(mode: string): Promise<Question[]> {
  const data = await request<unknown>(
    `/api/questions?mode=${encodeURIComponent(mode)}`,
    {},
    { fallback: "Failed to fetch questions" }
  );
  if (!isQuestionList(data)) {
    throw shapeError("The question list came back in an unexpected shape.", data);
  }
  return data;
}
export async function calculateResults(
  answers: Record<string, UserResponse>
): Promise<CalculateResponse> {
  const data = await request<unknown>(
    "/api/calculate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(answers),
    },
    { fallback: "Calculation failed" }
  );
  if (isRecord(data) && data.status !== "success") {
    const message = typeof data.error === "string" && data.error ? data.error : "Calculation failed";
    throw new ApiError(message, "http", { status: 200, body: data });
  }
  if (!isCalculateResponse(data)) {
    throw shapeError("The calculation came back in an unexpected shape.", data);
  }
  return data;
}
export async function fetchCoordinateRows(
  mode?: string,
  { signal }: { signal?: AbortSignal } = {}
): Promise<CoordinateRow[]> {
  const path = mode ? `/api/coordinates?mode=${encodeURIComponent(mode)}` : "/api/coordinates";
  const data = await request<unknown>(
    path,
    { signal },
    { fallback: "Failed to fetch compass coordinates" }
  );
  if (!isCoordinateRowList(data)) {
    throw shapeError("The compass coordinates came back in an unexpected shape.", data);
  }
  return data;
}
export async function fetchFamilyMeta(
  { signal }: { signal?: AbortSignal } = {}
): Promise<FamilyMetaRow[]> {
  const data = await request<unknown>(
    "/api/families",
    { signal },
    { fallback: "Failed to fetch family metadata" }
  );
  if (!isFamilyMetaRowList(data)) {
    throw shapeError("The family metadata came back in an unexpected shape.", data);
  }
  return data;
}
export async function fetchDevProfile(denomId: string, code?: string): Promise<DevProfileResponse> {
  const headers: Record<string, string> = {};
  if (code) headers["X-Dev-Tools-Code"] = code;
  const data = await request<unknown>(
    `/api/dev/profile?id=${encodeURIComponent(denomId)}`,
    { headers },
    { fallback: "The denomination profile could not be loaded" }
  );
  if (isRecord(data) && typeof data.error === "string" && data.error) {
    throw new ApiError(data.error, "malformed", { status: 200, body: data });
  }
  if (!isDevProfile(data)) {
    throw shapeError("The denomination profile came back in an unexpected shape.", data);
  }
  return data;
}
