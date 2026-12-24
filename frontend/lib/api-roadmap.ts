import type { RoadmapData, RoadmapStatus } from "./roadmap";
import { request } from "./http.ts";
import { fetchWrappedData, rethrowNotFound, sendJson } from "./api-shape.ts";
export function fetchRoadmap(): Promise<RoadmapData> {
  return fetchWrappedData<RoadmapData>(
    "/api/roadmap",
    { fallback: "Roadmap unavailable" },
    "Roadmap response was empty"
  );
}
export async function unlockRoadmap(code: string): Promise<void> {
  await request<unknown>(
    "/api/roadmap/unlock",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) },
    { adminCode: code, fallback: "Could not reach the API" }
  );
}
export async function updateRoadmapTask(
  taskId: string,
  status: RoadmapStatus,
  code: string
): Promise<void> {
  try {
    await sendJson<unknown>(
      "PATCH",
      `/api/roadmap/tasks/${encodeURIComponent(taskId)}`,
      { status },
      { adminCode: code, fallback: "Update failed" }
    );
  } catch (error) {
    rethrowNotFound(error, "That task no longer exists — reload the page.");
  }
}
