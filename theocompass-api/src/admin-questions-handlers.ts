import { AXIS_KEYS, validateQuestion } from "../../shared/rules/index.js";
import { json, parseLimit, type AdminEnv } from "./admin-editor-io";
import {
  loadCategories,
  loadHiddenDimensions,
  loadOptions,
  loadQuestion,
  needsScoring,
  payload,
  questionRecord,
  scoredCount,
  scoringFromRow,
  summarize,
  validationContext,
} from "./admin-questions-store";
import type { AxisScores, OptionRow, OptionWithScoring, QuestionRow } from "./admin-questions-types";
const MAX_LIMIT = 200;
const LIST_FILTERS = [
  "all",
  "quick",
  "standard",
  "deep",
  "needs-scoring",
  "missing-options",
  "errors",
] as const;
type ListFilter = (typeof LIST_FILTERS)[number];
function readFilter(value: string | null): ListFilter {
  const normalized = (value ?? "all").replace(/_/g, "-");
  return (LIST_FILTERS as readonly string[]).includes(normalized)
    ? (normalized as ListFilter)
    : "all";
}
export async function handleGetAdminQuestions(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const filter = readFilter(url.searchParams.get("filter"));
  const limit = parseLimit(url.searchParams.get("limit"), MAX_LIMIT);
  const categories = await loadCategories(env.DB);
  const context = validationContext(categories);
  const [questionResult, optionResult, scoringResult] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, category_code, priority_score, full_text, include_quick,
              display_order_quick, include_standard, display_order_standard,
              include_deep, display_order_deep
         FROM questions
        ORDER BY id`,
    ),
    env.DB.prepare(
      "SELECT id, question_id, answer_text, theological_label, description FROM answer_options ORDER BY question_id, id",
    ),
    env.DB.prepare(`SELECT answer_id, ${AXIS_KEYS.join(", ")} FROM answer_scoring`),
  ]);
  const questions = ((questionResult.results ?? []) as QuestionRow[]).slice();
  const optionRows = ((optionResult.results ?? []) as OptionRow[]).slice();
  const scoringById = new Map<string, AxisScores>();
  for (const row of (scoringResult.results ?? []) as Array<Record<string, unknown>>) {
    scoringById.set(String(row.answer_id), scoringFromRow(row));
  }
  const optionsByQuestion = new Map<string, OptionWithScoring[]>();
  for (const option of optionRows) {
    const list = optionsByQuestion.get(option.question_id) ?? [];
    list.push({ ...option, scoring: scoringById.get(option.id) ?? null });
    optionsByQuestion.set(option.question_id, list);
  }
  const rows = questions.map((question) => {
    const options = optionsByQuestion.get(question.id) ?? [];
    const validation = validateQuestion(questionRecord(question, options), context);
    return {
      id: question.id,
      category_code: question.category_code ?? "",
      full_text: question.full_text ?? "",
      priority_score: question.priority_score,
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
      option_count: options.length,
      scored_count: scoredCount(options),
      needs_scoring: needsScoring(options),
      validation: summarize(validation),
    };
  });
  rows.sort((left, right) => {
    const category = left.category_code.localeCompare(right.category_code);
    if (category !== 0) return category;
    const leftOrder = left.display_order.quick ?? Number.POSITIVE_INFINITY;
    const rightOrder = right.display_order.quick ?? Number.POSITIVE_INFINITY;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return left.id.localeCompare(right.id);
  });
  const filtered = rows.filter((row) => {
    switch (filter) {
      case "quick":
        return row.modes.quick;
      case "standard":
        return row.modes.standard;
      case "deep":
        return row.modes.deep;
      case "needs-scoring":
        return row.needs_scoring;
      case "missing-options":
        return row.option_count < 2;
      case "errors":
        return !row.validation.ok;
      default:
        return true;
    }
  });
  return json(
    {
      ok: true,
      filter,
      limit,
      total: filtered.length,
      categories,
      axis_keys: AXIS_KEYS,
      data: filtered.slice(0, limit),
    },
    200,
    headers,
  );
}
export async function handleGetAdminQuestion(
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const [question, options, categories, hidden] = await Promise.all([
    loadQuestion(env.DB, id),
    loadOptions(env.DB, id),
    loadCategories(env.DB),
    loadHiddenDimensions(env.DB, id),
  ]);
  if (question === null) {
    return json({ ok: false, error: `Question ${id} was not found.` }, 404, headers);
  }
  const validation = validateQuestion(
    questionRecord(question, options),
    validationContext(categories),
  );
  return json(
    {
      ok: true,
      record: { ...payload(question, options, validation), hidden_dimensions: hidden },
      categories,
      axis_keys: AXIS_KEYS,
      warnings: validation.warnings,
    },
    200,
    headers,
  );
}
