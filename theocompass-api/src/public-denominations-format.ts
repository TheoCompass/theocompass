export const CACHE_CONTROL = "public, max-age=300";
const SHORT_DESCRIPTION_LENGTH = 220;
export interface PublicEnv {
  DB: D1Database;
}
export interface SourceRow {
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string | null;
  description: string | null;
  url: string | null;
  retrieved_at: string | null;
  is_inferred: number | boolean | null;
  source_strength: string | null;
}
export interface PublicSource {
  citation_text: string;
  description: string;
  url: string;
  retrieved_at: string;
  is_inferred: boolean;
  source_strength: string;
}
export function publicSource(source: SourceRow): PublicSource {
  const inferred = source.is_inferred === true || source.is_inferred === 1;
  return {
    citation_text: source.citation_text ?? "",
    description: source.description ?? "",
    url: source.url ?? "",
    retrieved_at: source.retrieved_at ?? "",
    is_inferred: inferred,
    source_strength: inferred ? "inferred" : (source.source_strength ?? "secondary"),
  };
}
export function sourceKey(tableName: string, rowId: string): string {
  return `${tableName}\u0000${rowId}`;
}
export type PublicStance = {
  question_id: string;
  question_text: string;
  category_code: string;
  answer_text: string;
  answer_parts: string[];
  answer_labels: string[];
  answer_descriptions: string[];
  answer_option_ids: string[];
  question_sources: PublicSource[];
  option_sources: Record<string, PublicSource[]>;
  silence_type: "apathetic" | "hostile" | null;
  certainty: string;
  importance: 0 | 1 | 2 | 3 | 4 | null;
  sources: {
    answer: PublicSource[];
  };
};
export function citesAnswer(fieldName: string | null): boolean {
  return fieldName === null || fieldName === "" || fieldName === "answer";
}
export function membershipNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value
    .trim()
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/^[~<>\u2264\u2265\u2248]+\s*/, "");
  if (text === "" || text === "n/a" || text === "na" || text === "unknown") return null;
  const unitOf = (unit: string | undefined): number => {
    if (unit === "billion" || unit === "bn") return 1_000_000_000;
    if (unit === "million" || unit === "m") return 1_000_000;
    if (unit === "thousand" || unit === "k") return 1_000;
    return 1;
  };
  const range = /^([0-9]+(?:\.[0-9]+)?)\s*-\s*([0-9]+(?:\.[0-9]+)?)\s*(billion|million|thousand|bn|m|k)?$/.exec(
    text,
  );
  if (range) {
    const low = Number(range[1]);
    const high = Number(range[2]);
    if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
    return ((low + high) / 2) * unitOf(range[3]);
  }
  const match = /^([0-9]+(?:\.[0-9]+)?)\s*(billion|million|thousand|bn|m|k)?$/.exec(text);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return null;
  return base * unitOf(match[2]);
}
export function publicHeaders(headers: HeadersInit): Headers {
  const merged = new Headers(headers);
  merged.set("Cache-Control", CACHE_CONTROL);
  return merged;
}
export function shortDescription(description: string | null): string {
  const text = (description ?? "").trim();
  if (text.length <= SHORT_DESCRIPTION_LENGTH) return text;
  const cut = text.slice(0, SHORT_DESCRIPTION_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
export function activeFlag(value: number | string | null): 0 | 1 {
  return value === 1 || value === "1" ? 1 : 0;
}
const IMPORTANCE_BY_TOLERANCE: Record<string, 0 | 1 | 2 | 3 | 4> = {
  "Salvation issue": 0,
  Opposed: 1,
  Discerning: 2,
  Charitable: 3,
  "Extremely Accepting": 4,
};
export function importanceOf(tolerance: string | null): 0 | 1 | 2 | 3 | 4 | null {
  if (!tolerance) return null;
  return IMPORTANCE_BY_TOLERANCE[tolerance] ?? null;
}
export function silenceTypeOf(
  answer: { certainty: string | null; tolerance: string | null } | undefined,
  answerText: string,
): "apathetic" | "hostile" | null {
  if (answerText.trim() !== "") return null;
  if (answer?.certainty === "Not Sure" && answer?.tolerance === "Discerning") return "apathetic";
  if (answer?.certainty === "Certain" && answer?.tolerance === "Opposed") return "hostile";
  return null;
}
export function textOrNull(value: number | string | null): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === "") return null;
  if (/^\d{1,2}(?:st|nd|rd|th)$/i.test(text)) return `${text} century`;
  return text;
}
