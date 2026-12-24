import type { PublicFamily } from "./api-types.ts";
import { isPublicFamilyList } from "./guards.ts";
import { ApiError, request } from "./http.ts";
export type { PublicFamily } from "./api-types.ts";
export async function fetchPublicFamilies(): Promise<PublicFamily[]> {
  let body: { ok?: boolean; families?: unknown };
  try {
    body = await request<{ ok?: boolean; families?: unknown }>(
      "/api/denominations/families",
      { cache: "no-store" }
    );
  } catch (error) {
    if (error instanceof ApiError && error.code === "http" && error.status !== null) {
      throw new Error(`The family list answered HTTP ${error.status}.`, { cause: error });
    }
    throw error;
  }
  if (body.ok !== true || !isPublicFamilyList(body.families)) {
    throw new Error("The family list came back in a shape this page does not know.");
  }
  return body.families;
}
