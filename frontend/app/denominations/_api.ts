/**
 * The public denomination records.
 *
 * Read on the server, never in the browser: the two pages under
 * `app/denominations` are the one part of the product a crawler should be able
 * to read, and a list that arrives after hydration is a list a crawler does not
 * see. Both routes are `force-dynamic`, so `next build` never touches the
 * worker — the fetch happens per request, and the worker's own
 * `Cache-Control: public, max-age=300` is what keeps it cheap.
 *
 * The types here are the public contract, not the editor's: no axis, score or
 * validation field is expected on either response, so a field added by the
 * admin API cannot leak into a public page by accident.
 */

import { cache } from "react";

export interface PublicSource {
  citation_text: string;
  url: string;
  retrieved_at: string;
}

/** Cites one datum of a stance: the answer itself, its certainty, or its importance tier. */
export interface PublicStanceSources {
  answer: PublicSource[];
  certainty: PublicSource[];
  importance: PublicSource[];
}

export interface PublicStance {
  question_id: string;
  question_text: string;
  category_code: string;
  answer_text: string;
  /** The selected options, split into individual answers. Older API responses omit this. */
  answer_parts?: string[];
  /** Theological labels for the resolved options, parallel to the answer text. */
  answer_labels: string[];
  /** Plain-language descriptions for those labels, parallel to `answer_labels`. */
  answer_descriptions: string[];
  certainty: string;
  /** 0 = Core Dogma … 4 = Non-Essential; null when the stored tolerance is unknown. */
  importance: 0 | 1 | 2 | 3 | 4 | null;
  sources: PublicStanceSources;
}

export interface PublicFamily {
  family: string;
  count: number;
  active_count: number;
  /** Approximate worldwide members, when the family table records a figure. */
  approx_members: number | null;
  description: string | null;
}

export interface PublicDenominationSummary {
  id: string;
  name: string;
  family: string;
  region_origin: string | null;
  /** A display string from the source, e.g. "c. 30 AD" or "1054 AD". */
  founded_year: string | null;
  /** The API sends 0 or 1, not a boolean — see the contract in `public-denominations.ts`. */
  is_active: 0 | 1;
  /** The first ~140 characters of the description, produced by the worker. */
  short_description: string;
}

export interface PublicCategory {
  code: string;
  label: string;
}

export interface PublicDenomination {
  id: string;
  name: string;
  family: string;
  description: string | null;
  founded_year: string | null;
  region_origin: string | null;
  est_members_global: string | number | null;
  is_active: 0 | 1;
  stances: PublicStance[];
  categories: PublicCategory[];
}

/** Ten seconds, so a worker that is not running fails the page in seconds rather than minutes. */
const TIMEOUT_MS = 10_000;

/**
 * The worker's address.
 *
 * `getApiUrl()` in `christian-denominations/_helpers` asserts the variable is
 * set, because every caller of it runs after a build that had the variable. A
 * server component cannot make that assumption: it also runs in a checkout
 * where the worker has never started, so the fallback is the dev port.
 */
function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";
}

function request(path: string): Promise<Response> {
  return fetch(`${apiBase()}${path}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Every tradition, active and historic, in the order the worker returns them. */
export async function fetchPublicDenominations(): Promise<PublicDenominationSummary[]> {
  const response = await request("/api/denominations");
  if (!response.ok) {
    throw new Error(`The traditions list answered HTTP ${response.status}.`);
  }

  const body = (await response.json()) as { ok?: boolean; denominations?: unknown };
  if (body.ok !== true || !Array.isArray(body.denominations)) {
    throw new Error("The traditions list came back in a shape this page does not know.");
  }

  return body.denominations as PublicDenominationSummary[];
}

/** Families with their total and active tradition counts, for the home preview. */
export async function fetchPublicFamilies(): Promise<PublicFamily[]> {
  const response = await request("/api/denominations/families");
  if (!response.ok) {
    throw new Error(`The family list answered HTTP ${response.status}.`);
  }

  const body = (await response.json()) as { ok?: boolean; families?: unknown };
  if (body.ok !== true || !Array.isArray(body.families)) {
    throw new Error("The family list came back in a shape this page does not know.");
  }

  return body.families as PublicFamily[];
}

/**
 * One tradition, or `null` for an id the API does not have.
 *
 * Wrapped in `cache`, so `generateMetadata` and the page body share one request
 * rather than fetching the same record twice for one page view.
 */
export const fetchPublicDenomination = cache(
  async (id: string): Promise<PublicDenomination | null> => {
    const response = await request(`/api/denominations/${encodeURIComponent(id)}`);
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`That tradition answered HTTP ${response.status}.`);
    }

    const body = (await response.json()) as { ok?: boolean; denomination?: PublicDenomination };
    if (body.ok !== true || !body.denomination) {
      throw new Error("That tradition came back in a shape this page does not know.");
    }

    return body.denomination;
  },
);
