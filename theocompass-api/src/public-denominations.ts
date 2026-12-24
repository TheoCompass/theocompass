import { CATEGORY_LABELS, categoryLabel } from "../../shared/rules/categories.js";
import { selectedOptionIds, selectedOptionText } from "../../shared/rules/answers.js";
import { hasSelectionIds, loadSelections } from "./selected-options";
import {
  activeFlag,
  citesAnswer,
  importanceOf,
  membershipNumber,
  publicHeaders,
  publicSource,
  shortDescription,
  silenceTypeOf,
  sourceKey,
  textOrNull,
  type PublicEnv,
  type PublicSource,
  type PublicStance,
  type SourceRow,
} from "./public-denominations-format";
const SUMMARY_SELECT =
  "SELECT id, name, family, region_origin, founded_year, is_active, description" +
  " FROM denominations ORDER BY name COLLATE NOCASE, id";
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
interface FamilyRow {
  family: string;
  count: number | string;
  active_count: number | string | null;
  approx_members?: number | string | null;
  description?: string | null;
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
export { CATEGORY_LABELS };
const DETAIL_SELECT =
  "SELECT id, name, family, description, founded_year, region_origin, est_members_global, is_active" +
  " FROM denominations WHERE id = ?";
interface DetailRow {
  id: string;
  name: string;
  family: string | null;
  region_origin: string | null;
  founded_year: number | string | null;
  is_active: number | string | null;
  description: string | null;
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
        "SELECT table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength" +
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
  const recordSources: Record<string, PublicSource[]> = {};
  for (const source of sourcesByRow.get(sourceKey("denominations", row.id)) ?? []) {
    const field = source.field_name ?? "";
    (recordSources[field] ??= []).push(publicSource(source));
  }
  const questionIds = new Set<string>([
    ...answersByQuestion.keys(),
    ...selectionsByQuestion.keys(),
  ]);
  const stances: PublicStance[] = [...questionIds]
    .map((questionId): PublicStance => {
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
