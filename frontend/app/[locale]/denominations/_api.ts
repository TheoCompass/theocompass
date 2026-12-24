import { cache } from "react";
import { ApiError, request } from "../../../lib/http.ts";
export interface PublicSource {
  citation_text: string;
  description?: string;
  url: string;
  retrieved_at: string;
  is_inferred?: boolean;
  source_strength?: string;
}
export interface PublicStanceSources {
  answer: PublicSource[];
}
export interface PublicStance {
  question_id: string;
  question_text: string;
  category_code: string;
  answer_text: string;
  answer_parts?: string[];
  answer_labels: string[];
  answer_descriptions: string[];
  answer_option_ids?: string[];
  question_sources?: PublicSource[];
  option_sources?: Record<string, PublicSource[]>;
  silence_type?: "apathetic" | "hostile" | null;
  certainty: string;
  importance: 0 | 1 | 2 | 3 | 4 | null;
  sources: PublicStanceSources;
}
export interface PublicDenominationSummary {
  id: string;
  name: string;
  family: string;
  region_origin: string | null;
  founded_year: string | null;
  is_active: 0 | 1;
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
  record_sources?: Record<string, PublicSource[]>;
  stances: PublicStance[];
  categories: PublicCategory[];
}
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
