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
import { ApiError, request } from "../../../lib/http.ts";

export interface PublicSource {
  citation_text: string;
  /** A short (15–25 word) note on what this source says about this answer, or why it is inferred. */
  description?: string;
  url: string;
  retrieved_at: string;
  /** True for an inferred basis: the citation text states the basis and there is no written source to link. */
  is_inferred?: boolean;
}

/**
 * Citations for a stance. Certainty and tolerance (importance) are judgments
 * about the answer and are not cited separately, so the answer is the only bucket.
 */
export interface PublicStanceSources {
  answer: PublicSource[];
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
  /** Selected option ids, parallel to `answer_labels` and `answer_descriptions`. Older API responses omit this. */
  answer_option_ids?: string[];
  /** Citations for the question text itself. Older API responses omit this. */
  question_sources?: PublicSource[];
  /** Citations for each selected option's text, keyed by option id. Older API responses omit this. */
  option_sources?: Record<string, PublicSource[]>;
  /**
   * "apathetic" means the question does not apply to this tradition;
   * "hostile" means the tradition rejects the question's premise. Null or
   * absent for an affirmative stance or an older API response.
   */
  silence_type?: "apathetic" | "hostile" | null;
  certainty: string;
  /** 0 = Core Dogma … 4 = Non-Essential; null when the stored tolerance is unknown. */
  importance: 0 | 1 | 2 | 3 | 4 | null;
  sources: PublicStanceSources;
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
  /** The first ~220 characters of the description, produced by the worker. */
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
  /** Citations for the tradition's own record columns, keyed by column name ("" = whole record). */
  record_sources?: Record<string, PublicSource[]>;
  stances: PublicStance[];
  categories: PublicCategory[];
}

/** Every tradition, active and historic, in the order the worker returns them. */
export async function fetchPublicDenominations(): Promise<PublicDenominationSummary[]> {
  let body: { ok?: boolean; denominations?: unknown };
  try {
    body = await request<{ ok?: boolean; denominations?: unknown }>("/api/denominations", {
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === "http" && error.status !== null) {
      throw new Error(`The traditions list answered HTTP ${error.status}.`, { cause: error });
    }
    throw error;
  }

  if (body.ok !== true || !Array.isArray(body.denominations)) {
    throw new Error("The traditions list came back in a shape this page does not know.");
  }

  return body.denominations as PublicDenominationSummary[];
}

/**
 * One tradition, or `null` for an id the API does not have.
 *
 * Wrapped in `cache`, so `generateMetadata` and the page body share one request
 * rather than fetching the same record twice for one page view.
 */
export const fetchPublicDenomination = cache(
  async (id: string): Promise<PublicDenomination | null> => {
    let body: { ok?: boolean; denomination?: PublicDenomination };
    try {
      body = await request<{ ok?: boolean; denomination?: PublicDenomination }>(
        `/api/denominations/${encodeURIComponent(id)}`,
        { cache: "no-store" }
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === "http" && error.status !== null) {
        if (error.status === 404) return null;
        throw new Error(`That tradition answered HTTP ${error.status}.`, { cause: error });
      }
      throw error;
    }

    if (body.ok !== true || !body.denomination) {
      throw new Error("That tradition came back in a shape this page does not know.");
    }

    return body.denomination;
  },
);
