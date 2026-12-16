// The public side of the tradition data: two read-only endpoints the
// /denominations pages render on the server. Nothing here may select an axis
// column or a scoring table — the editor APIs own those, and a public payload
// that happens to carry Theol_Cons_Lib would leak the model the site sells.
//
// Both responses are cached for five minutes. The data changes when a moderator
// saves, not per request, and the free-tier D1 read allowance is the real
// constraint (see D1_LIMIT_REACHED in the developer guide).

import { CATEGORY_LABELS, categoryLabel } from "../../shared/rules/categories.js";
import { selectedOptionIds, selectedOptionText } from "../../shared/rules/answers.js";
import { hasSelectionIds, loadSelections } from "./selected-options.js";

const CACHE_CONTROL = "public, max-age=300";
const SHORT_DESCRIPTION_LENGTH = 220;

const SUMMARY_SELECT =
  "SELECT id, name, family, region_origin, founded_year, is_active, description" +
  " FROM denominations ORDER BY name COLLATE NOCASE, id";

const DETAIL_SELECT =
  "SELECT id, name, family, description, founded_year, region_origin, est_members_global, is_active" +
  " FROM denominations WHERE id = ?";

const FAMILY_SELECT =
  "SELECT COALESCE(family, '') AS family, COUNT(*) AS count," +
  " SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_count" +
  " FROM denominations GROUP BY COALESCE(family, '') ORDER BY family COLLATE NOCASE";

interface SummaryRow {
  id: string;
  name: string;
  family: string | null;
  region_origin: string | null;
  founded_year: number | string | null;
  is_active: number | string | null;
  description: string | null;
}

interface DetailRow extends SummaryRow {
  est_members_global: number | string | null;
}

interface QuestionRow {
  id: string;
  full_text: string | null;
  category_code: string | null;
}

interface OptionRow {
  id: string;
  question_id: string;
  answer_text: string | null;
  theological_label: string | null;
  description: string | null;
}

interface AnswerRow {
  question_id: string;
  certainty: string | null;
  tolerance: string | null;
}

interface FamilyRow {
  family: string;
  count: number | string;
  active_count: number | string | null;
  approx_members?: number | string | null;
  description?: string | null;
}

interface SourceRow {
  row_id: string;
  field_name: string | null;
  citation_text: string | null;
  url: string | null;
  retrieved_at: string | null;
}

interface PublicSource {
  citation_text: string;
  url: string;
  retrieved_at: string;
}

type PublicStance = {
  question_id: string;
  question_text: string;
  category_code: string;
  answer_text: string;
  answer_parts: string[];
  answer_labels: string[];
  answer_descriptions: string[];
  certainty: string;
  importance: 0 | 1 | 2 | 3 | 4 | null;
  sources: {
    answer: PublicSource[];
    certainty: PublicSource[];
    importance: PublicSource[];
  };
};

type SourceBucket = "answer" | "certainty" | "importance";

/**
 * Which datum a source reference cites. "tolerance" is the stored name for the
 * user-facing importance tier, so both names land in the importance bucket. An
 * empty or unknown field name is the whole row, which reads as the answer.
 */
function sourceBucket(fieldName: string | null): SourceBucket {
  if (fieldName === "certainty") return "certainty";
  if (fieldName === "tolerance" || fieldName === "importance") return "importance";
  return "answer";
}

/**
 * Read an approximate membership figure from the family metadata table. The
 * column is numeric in the admin import, but exports have also carried prose
 * ("1.3 billion", "900,000", "N/A"), so both spellings are accepted and
 * anything unreadable becomes null rather than zero.
 * @param {unknown} value Stored figure.
 * @returns {number | null} People, or null when unknown.
 */
function membershipNumber(value: unknown): number | null {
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
  // The export writes a point ("~1.3 Billion") or a band ("~30-40 Million",
  // "<100,000"). A band sorts by its midpoint; a ceiling sorts by the ceiling.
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

interface PublicEnv {
  DB: D1Database;
}

function publicHeaders(headers: HeadersInit): Headers {
  const merged = new Headers(headers);
  merged.set("Cache-Control", CACHE_CONTROL);
  return merged;
}

/** The first ~220 characters, cut at a word boundary so the card does not break mid-word. */
function shortDescription(description: string | null): string {
  const text = (description ?? "").trim();
  if (text.length <= SHORT_DESCRIPTION_LENGTH) return text;
  const cut = text.slice(0, SHORT_DESCRIPTION_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function activeFlag(value: number | string | null): 0 | 1 {
  return value === 1 || value === "1" ? 1 : 0;
}

/**
 * The public importance tier. The database stores a tolerance phrase ("Salvation
 * issue" ... "Extremely Accepting"); the site speaks in tiers ("Core Dogma" ...
 * "Non-Essential"). This is the only mapping between them, and an unknown or
 * empty value becomes null so the page hides the badge rather than invent one.
 */
const IMPORTANCE_BY_TOLERANCE: Record<string, 0 | 1 | 2 | 3 | 4> = {
  "Salvation issue": 0,
  Opposed: 1,
  Discerning: 2,
  Charitable: 3,
  "Extremely Accepting": 4,
};

function importanceOf(tolerance: string | null): 0 | 1 | 2 | 3 | 4 | null {
  if (!tolerance) return null;
  return IMPORTANCE_BY_TOLERANCE[tolerance] ?? null;
}

function textOrNull(value: number | string | null): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === "") return null;
  // Some rows store a bare ordinal ("19th") in a TEXT column; make the
  // display label self-contained without changing the underlying value.
  if (/^\d{1,2}(?:st|nd|rd|th)$/i.test(text)) return `${text} century`;
  return text;
}

export async function handleListPublicDenominations(
  env: PublicEnv,
  headers: HeadersInit,
): Promise<Response> {
  const rows = await env.DB.prepare(SUMMARY_SELECT).all<SummaryRow>();
  const denominations = (rows.results ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    family: row.family ?? "",
    region_origin: row.region_origin ?? null,
    founded_year: textOrNull(row.founded_year),
    is_active: activeFlag(row.is_active),
    short_description: shortDescription(row.description),
  }));

  return new Response(JSON.stringify({ ok: true, denominations }), {
    status: 200,
    headers: publicHeaders(headers),
  });
}

export async function handleListPublicFamilies(
  env: PublicEnv,
  headers: HeadersInit,
): Promise<Response> {
  const rows = await env.DB.prepare(FAMILY_SELECT).all<FamilyRow>();

  // Membership figures and prose live in denomination_families, which older
  // checkouts and the smallest test schemas do not have. This is a decorative
  // enrichment, not the source of truth for the directory, so a missing table
  // must not take the family list down with it.
  let metadata = new Map<string, FamilyRow>();
  try {
    const extra = await env.DB.prepare(
      "SELECT family_name AS family, approx_members, description FROM denomination_families",
    ).all<FamilyRow>();
    metadata = new Map((extra.results ?? []).map((entry) => [entry.family, entry]));
  } catch {
    metadata = new Map();
  }

  const families = (rows.results ?? [])
    .map((row) => {
      const meta = metadata.get(row.family);
      return {
        family: row.family,
        count: Number(row.count) || 0,
        active_count: Number(row.active_count) || 0,
        approx_members: membershipNumber(meta?.approx_members ?? null),
        description: meta?.description ?? null,
      };
    })
    .filter((family) => family.family !== "")
    .sort((left, right) => {
      const a = left.approx_members ?? -1;
      const b = right.approx_members ?? -1;
      if (a !== b) return b - a;
      return left.family.localeCompare(right.family);
    });
  return new Response(JSON.stringify({ ok: true, families }), {
    status: 200,
    headers: publicHeaders(headers),
  });
}

export async function handleGetPublicDenomination(
  env: PublicEnv,
  headers: HeadersInit,
  denominationId: string,
): Promise<Response> {
  const row = await env.DB.prepare(DETAIL_SELECT).bind(denominationId).first<DetailRow>();
  if (!row) {
    return new Response(JSON.stringify({ ok: false, error: `No tradition with id ${denominationId}.` }), {
      status: 404,
      headers: publicHeaders(headers),
    });
  }

  const withIds = await hasSelectionIds(env.DB);
  const [questions, options, answers, selections, sources] = await Promise.all([
    env.DB.prepare("SELECT id, full_text, category_code FROM questions ORDER BY id").all<QuestionRow>(),
    env.DB.prepare("SELECT id, question_id, answer_text, theological_label, description FROM answer_options ORDER BY id").all<OptionRow>(),
    env.DB
      .prepare("SELECT question_id, certainty, tolerance FROM denomination_answers WHERE denomination_id = ?")
      .bind(denominationId)
      .all<AnswerRow>(),
    loadSelections(env.DB, withIds, denominationId),
    env.DB
      .prepare(
        "SELECT row_id, field_name, citation_text, url, retrieved_at FROM source_refs" +
          " WHERE table_name = 'denomination_answers' AND substr(row_id, 1, ?) = ?" +
          " ORDER BY id",
      )
      .bind(denominationId.length + 1, `${denominationId}|`)
      .all<SourceRow>(),
  ]);

  const questionById = new Map((questions.results ?? []).map((question) => [question.id, question]));
  const optionsByQuestion = new Map<string, OptionRow[]>();
  for (const option of options.results ?? []) {
    const list = optionsByQuestion.get(option.question_id) ?? [];
    list.push(option);
    optionsByQuestion.set(option.question_id, list);
  }

  const answersByQuestion = new Map(
    (answers.results ?? []).map((answer) => [answer.question_id, answer]),
  );

  const selectionsByQuestion = new Map<string, typeof selections>();
  for (const selection of selections) {
    const list = selectionsByQuestion.get(selection.question_id) ?? [];
    list.push(selection);
    selectionsByQuestion.set(selection.question_id, list);
  }

  const sourcesByRow = new Map<string, SourceRow[]>();
  for (const source of sources.results ?? []) {
    const list = sourcesByRow.get(source.row_id) ?? [];
    list.push(source);
    sourcesByRow.set(source.row_id, list);
  }

  const questionIds = new Set<string>([
    ...answersByQuestion.keys(),
    ...selectionsByQuestion.keys(),
  ]);

  const stances = [...questionIds]
    .map((questionId) => {
      const question = questionById.get(questionId);
      const questionOptions = optionsByQuestion.get(questionId) ?? [];
      const optionTexts = questionOptions.map((option) => ({
        id: option.id,
        answer_text: option.answer_text ?? "",
      }));
      const rows = selectionsByQuestion.get(questionId) ?? [];
      const texts: string[] = [];
      const ids: string[] = [];
      for (const selection of rows) {
        const rowIds = selectedOptionIds(selection, optionTexts);
        for (const optionId of rowIds) {
          if (!ids.includes(optionId)) ids.push(optionId);
        }
        const trimmed = (selection.answer_text ?? "").trim();
        if (trimmed !== "" && !texts.includes(trimmed)) texts.push(trimmed);
      }
      const derived = selectedOptionText(ids, optionTexts);
      const answerText = derived !== "" ? derived : texts.join(", ");
      const optionById = new Map(questionOptions.map((option) => [option.id, option]));
      const optionByText = new Map(
        questionOptions.map((option) => [(option.answer_text ?? "").trim(), option]),
      );
      // Selections normally resolve by option id; the earliest imports stored
      // only the answer text, so fall back to the text before giving up on the
      // label and description.
      const resolvedOptions =
        ids.length > 0
          ? ids
              .map((id) => optionById.get(id))
              .filter((option): option is OptionRow => option !== undefined)
          : texts
              .map((text) => optionByText.get(text.trim()))
              .filter((option): option is OptionRow => option !== undefined);
      const answerLabels = resolvedOptions.map((option) => option.theological_label ?? "");
      const answerDescriptions = resolvedOptions.map((option) => option.description ?? "");
      const answerParts =
        resolvedOptions.length > 0
          ? resolvedOptions
              .map((option) => (option.answer_text ?? "").trim())
              .filter((text) => text !== "")
          : texts;
      const answer = answersByQuestion.get(questionId);
      const sourceRows = sourcesByRow.get(`${denominationId}|${questionId}`) ?? [];
      const sources = {
        answer: [] as PublicSource[],
        certainty: [] as PublicSource[],
        importance: [] as PublicSource[],
      };
      for (const source of sourceRows) {
        const publicSource: PublicSource = {
          citation_text: source.citation_text ?? "",
          url: source.url ?? "",
          retrieved_at: source.retrieved_at ?? "",
        };
        sources[sourceBucket(source.field_name)].push(publicSource);
      }

      return {
        question_id: questionId,
        question_text: question?.full_text ?? "",
        category_code: question?.category_code ?? "",
        answer_text: answerText,
        answer_parts: answerParts,
        answer_labels: answerLabels,
        answer_descriptions: answerDescriptions,
        certainty: answer?.certainty ?? "",
        importance: importanceOf(answer?.tolerance ?? null),
        sources,
      };
    })
    .sort((left, right) => {
      // Importance drives the default reading order: core dogma first, then
      // down to non-essential, with unrated stances last. A blank answer is a
      // stance too (apathetic silence), so it is not filtered out here.
      if (left.importance !== right.importance) {
        if (left.importance === null) return 1;
        if (right.importance === null) return -1;
        return left.importance - right.importance;
      }
      if (left.category_code !== right.category_code) {
        return left.category_code.localeCompare(right.category_code);
      }
      return left.question_id.localeCompare(right.question_id);
    });

  const categoryOrder = new Map(Object.keys(CATEGORY_LABELS).map((code, index) => [code, index]));
  const categories = [...new Set(stances.map((stance) => stance.category_code))]
    .sort((left, right) => {
      const a = categoryOrder.get(left) ?? Number.MAX_SAFE_INTEGER;
      const b = categoryOrder.get(right) ?? Number.MAX_SAFE_INTEGER;
      return a === b ? left.localeCompare(right) : a - b;
    })
    .map((code) => ({
      code,
      label: categoryLabel(code),
    }));

  return new Response(
    JSON.stringify({
      ok: true,
      denomination: {
        id: row.id,
        name: row.name,
        family: row.family ?? "",
        description: row.description ?? null,
        founded_year: textOrNull(row.founded_year),
        region_origin: row.region_origin ?? null,
        est_members_global: row.est_members_global ?? null,
        is_active: activeFlag(row.is_active),
        stances,
        categories,
      },
    }),
    { status: 200, headers: publicHeaders(headers) },
  );
}

/** Exported for the key-set test: the only keys a public payload may carry. */
export const PUBLIC_DENOMINATION_KEYS = [
  "id",
  "name",
  "family",
  "description",
  "founded_year",
  "region_origin",
  "est_members_global",
  "is_active",
  "stances",
  "categories",
];

export const PUBLIC_STANCE_KEYS = [
  "answer_descriptions",
  "answer_labels",
  "answer_parts",
  "answer_text",
  "category_code",
  "certainty",
  "importance",
  "question_id",
  "question_text",
  "sources",
];

export { CATEGORY_LABELS };
