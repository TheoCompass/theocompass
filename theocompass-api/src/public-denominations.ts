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
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string | null;
  description: string | null;
  url: string | null;
  retrieved_at: string | null;
  is_inferred: number | boolean | null;
}

interface PublicSource {
  citation_text: string;
  description: string;
  url: string;
  retrieved_at: string;
  is_inferred: boolean;
}

/** A reference as the page reads it: an inferred stance keeps its basis text and has no link. */
function publicSource(source: SourceRow): PublicSource {
  return {
    citation_text: source.citation_text ?? "",
    description: source.description ?? "",
    url: source.url ?? "",
    retrieved_at: source.retrieved_at ?? "",
    is_inferred: source.is_inferred === true || source.is_inferred === 1,
  };
}

function sourceKey(tableName: string, rowId: string): string {
  return `${tableName}\u0000${rowId}`;
}

type PublicStance = {
  question_id: string;
  question_text: string;
  category_code: string;
  answer_text: string;
  answer_parts: string[];
  answer_labels: string[];
  answer_descriptions: string[];
  /** The selected option ids, aligned with answer_labels and answer_descriptions. */
  answer_option_ids: string[];
  /** Citations attached to the question text itself (table questions, whole row). */
  question_sources: PublicSource[];
  /** Citations attached to each selected option's text or description, keyed by option id. */
  option_sources: Record<string, PublicSource[]>;
  /**
   * "apathetic" means the question does not apply to this tradition;
   * "hostile" means the tradition rejects the question's premise. Null for an
   * affirmative stance or an unrecognised blank row.
   */
  silence_type: "apathetic" | "hostile" | null;
  certainty: string;
  importance: 0 | 1 | 2 | 3 | 4 | null;
  /**
   * Citations for the answer. Certainty and tolerance are judgments about the
   * answer and are not cited separately, so the answer is the only bucket.
   */
  sources: {
    answer: PublicSource[];
  };
};

/**
 * Whether a stored reference cites the answer itself. A whole-row reference
 * (null/empty field) and the `answer` field qualify. Anything else is ignored:
 * certainty/tolerance are no longer citable fields, so legacy rows naming them
 * do not surface as answer citations.
 */
function citesAnswer(fieldName: string | null): boolean {
  return fieldName === null || fieldName === "" || fieldName === "answer";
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

/**
 * A silence is a stored stance with no selected option. Its two presets are
 * distinct: "Not Sure" + "Discerning" means the question falls outside the
 * tradition's beliefs, while "Certain" + "Opposed" rejects its premise. A
 * blank row with any other pair is not a recognised silence.
 */
function silenceTypeOf(
  answer: { certainty: string | null; tolerance: string | null } | undefined,
  answerText: string,
): "apathetic" | "hostile" | null {
  if (answerText.trim() !== "") return null;
  if (answer?.certainty === "Not Sure" && answer?.tolerance === "Discerning") return "apathetic";
  if (answer?.certainty === "Certain" && answer?.tolerance === "Opposed") return "hostile";
  return null;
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
    // One read covers every citation the page can show: the tradition's own
    // record columns, each question and option text, and the per-stance answer
    // rows. Scoring and hidden-dimension sources are deliberately not selected:
    // the public payload never carries the model.
    env.DB
      .prepare(
        "SELECT table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred" +
          " FROM source_refs" +
          " WHERE table_name IN ('denomination_answers', 'denominations', 'questions', 'answer_options')" +
          " ORDER BY id",
      )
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
    const key = sourceKey(source.table_name, source.row_id);
    const list = sourcesByRow.get(key) ?? [];
    list.push(source);
    sourcesByRow.set(key, list);
  }

  // Record-level citations, grouped by the denomination column they support.
  // A whole-row citation (field_name null) is filed under "" so the page can
  // still show it beside the record.
  const recordSources: Record<string, PublicSource[]> = {};
  for (const source of sourcesByRow.get(sourceKey("denominations", row.id)) ?? []) {
    const field = source.field_name ?? "";
    (recordSources[field] ??= []).push(publicSource(source));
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
      const sourceRows = sourcesByRow.get(sourceKey("denomination_answers", `${denominationId}|${questionId}`)) ?? [];
      const sources = {
        answer: sourceRows.filter((source) => citesAnswer(source.field_name)).map(publicSource),
      };
      const questionSources = (sourcesByRow.get(sourceKey("questions", questionId)) ?? []).map(
        publicSource,
      );
      const optionSources: Record<string, PublicSource[]> = {};
      for (const option of resolvedOptions) {
        const rows = sourcesByRow.get(sourceKey("answer_options", option.id)) ?? [];
        if (rows.length > 0) optionSources[option.id] = rows.map(publicSource);
      }

      return {
        question_id: questionId,
        question_text: question?.full_text ?? "",
        category_code: question?.category_code ?? "",
        answer_text: answerText,
        answer_parts: answerParts,
        answer_labels: answerLabels,
        answer_descriptions: answerDescriptions,
        answer_option_ids: resolvedOptions.map((option) => option.id),
        question_sources: questionSources,
        option_sources: optionSources,
        silence_type: silenceTypeOf(answer, answerText),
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
        record_sources: recordSources,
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
  "record_sources",
  "stances",
  "categories",
];

export const PUBLIC_STANCE_KEYS = [
  "answer_descriptions",
  "answer_labels",
  "answer_option_ids",
  "answer_parts",
  "answer_text",
  "category_code",
  "certainty",
  "importance",
  "option_sources",
  "question_id",
  "question_sources",
  "question_text",
  "sources",
];

export { CATEGORY_LABELS };
