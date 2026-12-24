import { AXIS_KEYS, validateDenomination } from "../../shared/rules/index.js";
import { isActive } from "../../shared/rules/labels.js";
import { json, parseLimit, parseOffset, type AdminEnv } from "./admin-editor-io";
import { LIST_QUERY } from "./admin-denominations-write";
import {
  answersForValidation,
  loadAnswerRecords,
  loadDenomination,
  loadReference,
  summarize,
  validationContext,
} from "./admin-denominations-store";
import type { DenominationRow } from "./admin-denominations-types";
const MAX_LIMIT = 250;
const LIST_FILTERS = ["all", "active", "errors", "missing_quick"] as const;
type ListFilter = (typeof LIST_FILTERS)[number];
function isListFilter(value: string | null): value is ListFilter {
  return value !== null && (LIST_FILTERS as readonly string[]).includes(value);
}
export async function handleGetAdminDenominations(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const rawFilter = url.searchParams.get("filter");
  const filter: ListFilter = isListFilter(rawFilter) ? rawFilter : "all";
  const limit = parseLimit(url.searchParams.get("limit"), MAX_LIMIT);
  const offset = parseOffset(url.searchParams.get("offset"));
  const reference = await loadReference(env.DB, false);
  const context = validationContext(reference);
  const answersByDenomination = await loadAnswerRecords(env.DB, reference);
  const rowsResult = await env.DB.prepare(LIST_QUERY).all<Record<string, unknown>>();
  const rows = ((rowsResult.results ?? []) as unknown as Array<
    DenominationRow & { answer_count: number; quick_answered: number }
  >).map((row) => {
    const validation = validateDenomination(
      { ...row, answers: answersForValidation(answersByDenomination.get(row.id)) },
      context,
    );
    return {
      id: row.id,
      name: row.name ?? "",
      family: row.family ?? "",
      is_active: isActive(row.is_active),
      answer_count: Number(row.answer_count ?? 0),
      quick_answered: Number(row.quick_answered ?? 0),
      quick_total: reference.quickTotal,
      validation: summarize(validation),
    };
  });
  const filtered = rows.filter((row) => {
    switch (filter) {
      case "active":
        return row.is_active;
      case "errors":
        return !row.validation.ok;
      case "missing_quick":
        return row.quick_answered < row.quick_total;
      default:
        return true;
    }
  });
  return json(
    {
      ok: true,
      filter,
      limit,
      offset,
      total: filtered.length,
      quick_total: reference.quickTotal,
      data: filtered.slice(offset, offset + limit),
    },
    200,
    headers,
  );
}
export async function handleGetAdminDenomination(
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const reference = await loadReference(env.DB, true);
  const denomination = await loadDenomination(env.DB, id, reference.hasUpdatedAt);
  if (denomination === null) {
    return json({ ok: false, error: `Denomination ${id} was not found.` }, 404, headers);
  }
  const answersById = await loadAnswerRecords(env.DB, reference, id);
  const answers = answersForValidation(answersById.get(id));
  const validation = validateDenomination({ ...denomination, answers }, validationContext(reference));
  const questions = reference.questions.map((question) => {
    const options = reference.optionsByQuestion.get(question.id) ?? [];
    return {
      id: question.id,
      category_code: question.category_code,
      full_text: question.full_text ?? "",
      modes: {
        quick: question.include_quick === 1,
        standard: question.include_standard === 1,
        deep: question.include_deep === 1,
      },
      display_order: {
        quick: question.display_order_quick,
        standard: question.display_order_standard,
        deep: question.display_order_deep,
      },
      options: options.map((option) => ({
        id: option.id,
        answer_text: option.answer_text ?? "",
        theological_label: option.theological_label,
        description: option.description,
      })),
    };
  });
  return json(
    {
      ok: true,
      data: {
        denomination: { ...denomination, is_active: isActive(denomination.is_active) },
        answers,
        questions,
        families: [...reference.families],
        axis_keys: AXIS_KEYS,
        scoring: reference.scoring === null ? {} : Object.fromEntries(reference.scoring),
        updated_at: reference.hasUpdatedAt ? denomination.updated_at ?? null : null,
        counts: {
          quick: reference.quickTotal,
          standard: reference.standardTotal,
          deep: reference.deepTotal,
          answered: answers.filter((answer) => answer.answer_text !== "").length,
        },
        validation: summarize(validation),
      },
    },
    200,
    headers,
  );
}
