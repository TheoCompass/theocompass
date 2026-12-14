/**
 * Anonymous public reads that a client component may call.
 *
 * `app/[locale]/denominations/_api.ts` is the server-side public API module:
 * it uses `react`'s `cache()` to share one request between `generateMetadata`
 * and the page body. A client component importing that module would pull the
 * server cache wrapper into the browser bundle. The home page's traditions
 * preview only needs the family list, so that anonymous read lives here and
 * goes through the same shared transport as every other call.
 */

import type { PublicFamily } from "./api-types.ts";
import { isPublicFamilyList } from "./guards.ts";
import { ApiError, request } from "./http.ts";

export type { PublicFamily } from "./api-types.ts";

/** Families with their total and active tradition counts, for the home preview. */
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
