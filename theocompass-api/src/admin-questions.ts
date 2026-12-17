// Admin question editor — slice 2.
//
// The rules live in shared/rules and are imported here and in the form, so the
// browser's client-side check and this server-side check cannot drift. This
// module owns only D1 I/O: the list payload, one question with its options, and
// the atomic save (question row, option diff, scoring rows, and the
// denomination_selected_options cascade).
//
// The 12-axis vectors are written as zeros for a new option by the slice 2
// save; slice 3 owns every other write to them, plus `hidden_dimensions`. Both
// scoring handlers below run the shared rule first and write only
// `answer_scoring` or `hidden_dimensions` — the precompute stays a separate,
// explicit step.

import {
  AXIS_KEYS,
  MODE_FLAGS,
  isAxisNA,
  isScoringFilled,
  scoringVector,
  validateQuestion,
  validateScoring,
  validateSourceRef,
} from "../../shared/rules/index.js";
import { splitMultiSelect } from "../../shared/rules/answers.js";
import { preview } from "../../shared/rules/text.js";

import type { AdminEnv } from "./admin-denominations";
import {
  buildSourceDiff,
  sourceSnapshot,
  type SourceDiffEntry,
} from "./admin-source-diff";
import {
  hasSelectionIds,
  idsAnswerText,
  loadSelections,
  rowOptionIds,
  type SelectionRow,
} from "./selected-options";

interface QuestionRow {
  id: string;
  category_code: string | null;
  priority_score: number | null;
  full_text: string | null;
  include_quick: number | null;
  display_order_quick: number | null;
  include_standard: number | null;
  display_order_standard: number | null;
  include_deep: number | null;
  display_order_deep: number | null;
}

interface OptionRow {
  id: string;
  question_id: string;
  answer_text: string | null;
  theological_label: string | null;
  description: string | null;
}

interface OptionWithScoring extends OptionRow {
  scoring: Record<string, number | null> | null;
}

interface StoredSelection {
  denomination_id: string;
  question_id: string;
  answer_text: string | null;
}

interface RuleFinding {
  row: number;
  column: string;
  rule: string;
  message: string;
}

interface ValidationSummary {
  ok: boolean;
  error_count: number;
  warning_count: number;
  first_error: string | null;
  first_warning: string | null;
}

/** One option as the request supplied it. */
interface SubmittedOption {
  id: string;
  answer_text: string;
  theological_label: string;
  description: string | null;
}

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

function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "content-type": "application/json; charset=utf-8" },
  });
}

/** Accept the kebab-case filter and the underscore spelling. */
function readFilter(value: string | null): ListFilter {
  const normalized = (value ?? "all").replace(/_/g, "-");
  return (LIST_FILTERS as readonly string[]).includes(normalized)
    ? (normalized as ListFilter)
    : "all";
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Normalize a mode flag without hiding a bad value from the rule. */
function modeValue(value: unknown, fallback: unknown): unknown {
  if (value === undefined) return fallback;
  if (value === true) return 1;
  if (value === false) return 0;
  if (value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : String(value);
}

function summarize(result: { errors: unknown[]; warnings: unknown[] }): ValidationSummary {
  const errors = result.errors as RuleFinding[];
  const warnings = result.warnings as RuleFinding[];
  return {
    ok: errors.length === 0,
    error_count: errors.length,
    warning_count: warnings.length,
    first_error: errors[0]?.message ?? null,
    first_warning: warnings[0]?.message ?? null,
  };
}

async function loadCategories(db: D1Database): Promise<string[]> {
  const result = await db
    .prepare(
      `SELECT DISTINCT category_code
         FROM questions
        WHERE category_code IS NOT NULL AND TRIM(category_code) <> ''
        ORDER BY category_code`,
    )
    .all<{ category_code: string }>();
  return (result.results ?? []).map((row) => row.category_code);
}

function scoringFromRow(row: Record<string, unknown>): Record<string, number | null> {
  // D1 reports result columns in lower case even when the SELECT spells them
  // with the canonical axis case, so match the axis names case-insensitively.
  const keys = Object.keys(row);
  const values: Record<string, number | null> = {};
  for (const axis of AXIS_KEYS) {
    const key = keys.find((name) => name.toLowerCase() === axis.toLowerCase());
    const raw = key === undefined ? undefined : row[key];
    values[axis] = raw === null || raw === undefined ? null : Number(raw);
  }
  return values;
}

/**
 * Turn a validated `axes` object into column values: a number, or `null` for
 * the N/A marker. Validation has already checked presence and range; this only
 * picks the stored spelling, which is NULL — what D1 already holds for the
 * seven CHR_19 super_nat cells the master CSV writes as N/A.
 */
function axisValues(axes: Record<string, unknown>): Record<string, number | null> {
  const keys = Object.keys(axes);
  const values: Record<string, number | null> = {};
  for (const canonical of AXIS_KEYS) {
    const key = keys.find((name) => name.toLowerCase() === canonical.toLowerCase());
    const raw = key === undefined ? null : axes[key];
    values[canonical] = isAxisNA(raw) ? null : Number(String(raw).trim());
  }
  return values;
}

/**
 * Options for one question, in id order (the schema has no display_order), each
 * with its scoring row. A `null` scoring means the pairing row is missing.
 */
async function loadOptions(db: D1Database, questionId: string): Promise<OptionWithScoring[]> {
  const result = await db
    .prepare(
      `SELECT o.id, o.question_id, o.answer_text, o.theological_label, o.description,
              s.answer_id AS scoring_id, ${AXIS_KEYS.map((axis) => `s.${axis}`).join(", ")}
         FROM answer_options o
         LEFT JOIN answer_scoring s ON s.answer_id = o.id
        WHERE o.question_id = ?
        ORDER BY o.id`,
    )
    .bind(questionId)
    .all<Record<string, unknown>>();
  return (result.results ?? []).map((row) => ({
    id: String(row.id),
    question_id: String(row.question_id),
    answer_text: (row.answer_text as string | null) ?? null,
    theological_label: (row.theological_label as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    scoring: row.scoring_id === null || row.scoring_id === undefined ? null : scoringFromRow(row),
  }));
}

/**
 * Statements that keep the denormalised `denomination_selected_options.answer_text`
 * cells in step with an option rename. Option ids are the stable reference: a
 * row with ids is rebuilt from the new texts, a legacy text-only row is rewritten
 * part by part using the question's own option list, so a text containing a
 * comma is never broken apart. Shared by the editor save and the import apply so
 * the two write paths cannot drift.
 */
async function selectionRenameStatements(
  db: D1Database,
  questionId: string,
  before: Array<{ id: string; answer_text: string | null }>,
  after: Array<{ id: string; answer_text: string | null }>,
): Promise<D1PreparedStatement[]> {
  const beforeById = new Map(before.map((option) => [option.id, option.answer_text ?? ""]));
  const renames = new Map<string, string>();
  let changedText = false;
  for (const option of after) {
    const oldText = beforeById.get(option.id);
    if (oldText === undefined) continue;
    const newText = option.answer_text ?? "";
    if (oldText === newText) continue;
    changedText = true;
    if (oldText !== "") renames.set(oldText, newText);
  }
  if (!changedText) return [];

  const withIds = await hasSelectionIds(db);
  const allSelections = await loadSelections(db, withIds);
  const selections = allSelections.filter((selection) => selection.question_id === questionId);
  const oldTexts = before
    .map((option) => option.answer_text ?? "")
    .filter((text) => text !== "");
  const rewrites = new Map<string, { before: string; after: string; denom: string }>();
  for (const selection of selections as SelectionRow[]) {
    const raw = String(selection.answer_text ?? "");
    if (raw === "") continue;
    const ids = rowOptionIds(selection, before);
    if (ids.length > 0) {
      const next = idsAnswerText(ids, after);
      if (next !== "" && next !== raw) {
        rewrites.set(`${selection.denomination_id}\u0000${raw}`, {
          before: raw,
          after: next,
          denom: selection.denomination_id,
        });
      }
      continue;
    }
    const parts = selectionParts(raw, oldTexts);
    let changed = false;
    const next = parts.map((part) => {
      const replacement = renames.get(part);
      if (replacement === undefined) return part;
      changed = true;
      return replacement;
    });
    if (changed) {
      rewrites.set(`${selection.denomination_id}\u0000${raw}`, {
        before: raw,
        after: next.join(", "),
        denom: selection.denomination_id,
      });
    }
  }
  return [...rewrites.values()].map((rewrite) =>
    db
      .prepare(
        "UPDATE denomination_selected_options SET answer_text = ? WHERE question_id = ? AND denomination_id = ? AND answer_text = ?",
      )
      .bind(rewrite.after, questionId, rewrite.denom, rewrite.before),
  );
}

/**
 * The question's hidden-dimensions row, or `null` when it has none yet (the
 * editor offers an Add button in that case). Columns are read the same
 * case-insensitive way as an option vector.
 */
async function loadHiddenDimensions(
  db: D1Database,
  questionId: string,
): Promise<Record<string, number | null> | null> {
  const row = await db
    .prepare(
      `SELECT question_id, ${AXIS_KEYS.join(", ")}
         FROM hidden_dimensions
        WHERE question_id = ?`,
    )
    .bind(questionId)
    .first<Record<string, unknown>>();
  return row === null || row === undefined ? null : scoringVector(row);
}

async function loadQuestion(db: D1Database, id: string): Promise<QuestionRow | null> {
  const result = await db
    .prepare(
      `SELECT id, category_code, priority_score, full_text, include_quick,
              display_order_quick, include_standard, display_order_standard,
              include_deep, display_order_deep
         FROM questions
        WHERE id = ?`,
    )
    .bind(id)
    .all<QuestionRow>();
  return (result.results?.[0] ?? null) as QuestionRow | null;
}

/** The record shape shared/rules expects: question plus option rows. */
function questionRecord(row: QuestionRow, options: OptionWithScoring[]) {
  return {
    id: row.id,
    category_code: row.category_code,
    full_text: row.full_text,
    priority_score: row.priority_score,
    include_quick: row.include_quick,
    include_standard: row.include_standard,
    include_deep: row.include_deep,
    display_order_quick: row.display_order_quick,
    display_order_standard: row.display_order_standard,
    display_order_deep: row.display_order_deep,
    options: options.map((option) => ({
      id: option.id,
      answer_text: option.answer_text,
      theological_label: option.theological_label,
      description: option.description,
      scoring: option.scoring,
    })),
  };
}

function scoredCount(options: OptionWithScoring[]): number {
  return options.filter((option) => isScoringFilled(option.scoring)).length;
}

function needsScoring(options: OptionWithScoring[]): boolean {
  return options.some((option) => option.scoring === null || !isScoringFilled(option.scoring));
}

function payload(
  row: QuestionRow,
  options: OptionWithScoring[],
  validation: { errors: unknown[]; warnings: unknown[] },
) {
  return {
    id: row.id,
    category_code: row.category_code,
    full_text: row.full_text ?? "",
    priority_score: row.priority_score,
    modes: {
      quick: row.include_quick === 1,
      standard: row.include_standard === 1,
      deep: row.include_deep === 1,
    },
    display_order: {
      quick: row.display_order_quick,
      standard: row.display_order_standard,
      deep: row.display_order_deep,
    },
    options: options.map((option) => ({
      id: option.id,
      answer_text: option.answer_text ?? "",
      theological_label: option.theological_label ?? "",
      description: option.description ?? "",
      scoring: option.scoring,
    })),
    option_count: options.length,
    scored_count: scoredCount(options),
    validation: summarize(validation),
  };
}

function validationContext(categories: string[]) {
  return { categories, modes: MODE_FLAGS };
}

/**
 * GET /api/admin/questions
 *
 * One row per question with its validation summary. The list is capped rather
 * than paged: the master data has a few hundred questions and the editor needs
 * the whole scoring picture to sort and filter it.
 */
export async function handleGetAdminQuestions(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const filter = readFilter(url.searchParams.get("filter"));
  const requestedLimit = Number(url.searchParams.get("limit") ?? MAX_LIMIT);
  const limit =
    Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(Math.floor(requestedLimit), MAX_LIMIT)
      : MAX_LIMIT;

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

  const questions = ((questionResult.results ?? []) as unknown as QuestionRow[]).slice();
  const optionRows = ((optionResult.results ?? []) as unknown as OptionRow[]).slice();

  const scoringById = new Map<string, Record<string, number | null>>();
  for (const row of (scoringResult.results ?? []) as unknown as Record<string, unknown>[]) {
    scoringById.set(String(row.answer_id), scoringFromRow(row));
  }

  const optionsByQuestion = new Map<string, OptionWithScoring[]>();
  for (const option of optionRows) {
    const list = optionsByQuestion.get(option.question_id) ?? [];
    list.push({
      ...option,
      scoring: scoringById.get(option.id) ?? null,
    });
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

/** GET /api/admin/questions/:id */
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

/** Parse the submitted options; `null` means "not supplied" (PATCH keeps them). */
function readSubmittedOptions(value: unknown): SubmittedOption[] | null | string {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return "options must be an array.";
  const options: SubmittedOption[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") {
      return "Each option must be an object.";
    }
    const option = entry as Record<string, unknown>;
    options.push({
      id: textOrNull(option.id) ?? "",
      answer_text: String(option.answer_text ?? "").trim(),
      theological_label: String(option.theological_label ?? "").trim(),
      description: textOrNull(option.description),
    });
  }
  return options;
}

/** Next free `<category>_NN` id. */
function nextQuestionId(category: string, existingIds: string[]): string {
  const prefix = `${category}_`;
  let next = 1;
  for (const id of existingIds) {
    if (!id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^\d+$/.test(rest)) continue;
    next = Math.max(next, Number(rest) + 1);
  }
  const candidate = (value: number) => `${prefix}${String(value).padStart(2, "0")}`;
  let id = candidate(next);
  while (existingIds.includes(id)) id = candidate((next += 1));
  return id;
}

/** Next free `<questionId>_A<NN>` id. */
function nextOptionId(questionId: string, existingIds: string[]): string {
  const prefix = `${questionId}_A`;
  let next = 1;
  for (const id of existingIds) {
    if (!id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^\d+$/.test(rest)) continue;
    next = Math.max(next, Number(rest) + 1);
  }
  const candidate = (value: number) => `${prefix}${String(value).padStart(2, "0")}`;
  let id = candidate(next);
  while (existingIds.includes(id)) id = candidate((next += 1));
  return id;
}

/**
 * Split a stored multi-select cell into its option texts. A cell that is a
 * single option (or unrecognised text) comes back as one part, so the cascade
 * compares like with like without ever splitting on commas.
 */
function selectionParts(raw: string, optionTexts: string[]): string[] {
  if (raw === "") return [];
  const parts = splitMultiSelect(raw, optionTexts);
  return parts === null ? [raw] : parts;
}

function questionUpsert(db: D1Database, row: {
  id: string;
  category_code: string;
  priority_score: number | string | null;
  full_text: string;
  include_quick: unknown;
  display_order_quick: number | null;
  include_standard: unknown;
  display_order_standard: number | null;
  include_deep: unknown;
  display_order_deep: number | null;
}): D1PreparedStatement {
  const columns = [
    "id",
    "category_code",
    "priority_score",
    "full_text",
    "include_quick",
    "display_order_quick",
    "include_standard",
    "display_order_standard",
    "include_deep",
    "display_order_deep",
  ];
  const values = [
    row.id,
    row.category_code,
    row.priority_score,
    row.full_text,
    row.include_quick,
    row.display_order_quick,
    row.include_standard,
    row.display_order_standard,
    row.include_deep,
    row.display_order_deep,
  ];
  return db
    .prepare(
      `INSERT INTO questions (${columns.join(", ")})
       VALUES (${columns.map(() => "?").join(", ")})
       ON CONFLICT(id) DO UPDATE SET ${columns
         .filter((column) => column !== "id")
         .map((column) => `${column} = excluded.${column}`)
         .join(", ")}`,
    )
    .bind(...values);
}

function scoringInsert(db: D1Database, optionId: string): D1PreparedStatement {
  const columns = ["answer_id", ...AXIS_KEYS];
  const values = [optionId, ...AXIS_KEYS.map(() => 0)];
  return db
    .prepare(
      `INSERT INTO answer_scoring (${columns.join(", ")})
       VALUES (${columns.map(() => "?").join(", ")})`,
    )
    .bind(...values);
}

async function saveQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string | null,
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "The request body must be JSON." }, 400, headers);
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }

  const parsed = readSubmittedOptions(body.options);
  if (typeof parsed === "string") {
    return json({ ok: false, error: parsed }, 400, headers);
  }
  const submitted: SubmittedOption[] | null = parsed;
  if (id === null && submitted === null) {
    return json({ ok: false, error: "options must be an array." }, 400, headers);
  }

  const categories = await loadCategories(env.DB);
  const context = validationContext(categories);

  const current = id === null ? null : await loadQuestion(env.DB, id);
  if (id !== null && current === null) {
    return json({ ok: false, error: `Question ${id} was not found.` }, 404, headers);
  }
  const existing = id === null ? [] : await loadOptions(env.DB, id as string);
  const existingById = new Map(existing.map((option) => [option.id, option]));

  if (submitted !== null) {
    const seen = new Set<string>();
    for (const option of submitted) {
      if (option.id === "") continue;
      if (seen.has(option.id)) {
        return json({ ok: false, error: "Each option may appear only once." }, 400, headers);
      }
      seen.add(option.id);
    }
  }

  // The options the save would leave behind: a submitted option whose id is
  // unknown is new (the handler inserts it and its zeroed scoring row), and a
  // stored option missing from a supplied list is removed.
  const merged: Array<{
    id: string;
    answer_text: string;
    theological_label: string;
    description: string | null;
    scoring: Record<string, number | null> | null;
  }> =
    submitted === null
      ? existing.map((option) => ({
          id: option.id,
          answer_text: option.answer_text ?? "",
          theological_label: option.theological_label ?? "",
          description: option.description,
          scoring: option.scoring,
        }))
      : submitted.map((option) => {
          const stored = option.id === "" ? undefined : existingById.get(option.id);
          return {
            id: stored?.id ?? "",
            answer_text: option.answer_text,
            theological_label: option.theological_label,
            description: option.description,
            // Scoring is never read from the client: the stored row is the
            // record, and a new option gets zeros from this save.
            scoring: stored?.scoring ?? null,
          };
        });

  const record = {
    id: current?.id ?? "",
    category_code:
      body.category_code === undefined
        ? current?.category_code ?? ""
        : textOrNull(body.category_code) ?? "",
    full_text:
      body.full_text === undefined
        ? current?.full_text ?? ""
        : String(body.full_text ?? "").trim(),
    priority_score:
      body.priority_score === undefined
        ? current?.priority_score ?? null
        : body.priority_score === ""
          ? null
          : Number.isFinite(Number(body.priority_score))
            ? Number(body.priority_score)
            : String(body.priority_score),
    include_quick: modeValue(body.include_quick, current?.include_quick ?? null),
    display_order_quick:
      body.display_order_quick === undefined
        ? current?.display_order_quick ?? null
        : numberOrNull(body.display_order_quick),
    include_standard: modeValue(body.include_standard, current?.include_standard ?? null),
    display_order_standard:
      body.display_order_standard === undefined
        ? current?.display_order_standard ?? null
        : numberOrNull(body.display_order_standard),
    include_deep: modeValue(body.include_deep, current?.include_deep ?? null),
    display_order_deep:
      body.display_order_deep === undefined
        ? current?.display_order_deep ?? null
        : numberOrNull(body.display_order_deep),
    options: merged,
  };

  const validation = validateQuestion(record, context);
  if (validation.errors.length > 0) {
    return json({ ok: false, errors: validation.errors, warnings: validation.warnings }, 422, headers);
  }

  const statements: D1PreparedStatement[] = [];
  const errors: RuleFinding[] = [];

  const removed =
    submitted === null
      ? []
      : existing.filter((option) => !submitted.some((entry) => entry.id === option.id));

  // A removed option may still be selected by denominations. Nothing is
  // cascaded on delete: the author reassigns those answers first.
  if (removed.length > 0) {
    const withIds = await hasSelectionIds(env.DB);
    const allSelections = await loadSelections(env.DB, withIds);
    const selections = allSelections.filter((selection) => selection.question_id === id);
    const oldTexts = existing
      .map((option) => option.answer_text ?? "")
      .filter((text) => text !== "");
    const optionRefs = existing.map((option) => ({
      id: option.id,
      answer_text: option.answer_text,
    }));
    for (const option of removed) {
      const answerText = option.answer_text ?? "";
      if (answerText === "") continue;
      const owners = selections
        .filter((selection) => {
          if (rowOptionIds(selection, optionRefs).includes(option.id)) return true;
          return selectionParts(String(selection.answer_text ?? ""), oldTexts).includes(
            answerText,
          );
        })
        .map((selection) => selection.denomination_id);
      if (owners.length === 0) continue;
      errors.push({
        row: existing.indexOf(option) + 2,
        column: "answer_options",
        rule: "answer_option_in_use",
        message: `answer option ${preview(answerText)} is selected by ${owners.length} denomination answer(s): ${owners.join(", ")}; reassign those answers before removing it`,
      });
    }
    if (errors.length > 0) {
      return json({ ok: false, errors, warnings: validation.warnings }, 422, headers);
    }
  }

  const questionIds = (
    (await env.DB.prepare("SELECT id FROM questions").all<{ id: string }>()).results ?? []
  ).map((row) => row.id);
  const questionId =
    id ?? nextQuestionId(String(record.category_code), questionIds);

  statements.push(
    questionUpsert(env.DB, {
      id: questionId,
      category_code: String(record.category_code),
      priority_score: record.priority_score,
      full_text: String(record.full_text),
      include_quick: record.include_quick,
      display_order_quick: record.display_order_quick,
      include_standard: record.include_standard,
      display_order_standard: record.display_order_standard,
      include_deep: record.include_deep,
      display_order_deep: record.display_order_deep,
    }),
  );

  if (submitted !== null) {
    for (const option of submitted) {
      if (option.id === "") continue;
      const stored = existingById.get(option.id);
      if (stored === undefined) continue;
      const oldText = stored.answer_text ?? "";
      if (oldText === option.answer_text) continue;
      statements.push(
        env.DB.prepare(
          "UPDATE answer_options SET answer_text = ?, theological_label = ?, description = ? WHERE id = ?",
        ).bind(option.answer_text, option.theological_label, option.description, option.id),
      );
    }
    // Options whose text did not change may still need a label/description edit.
    for (const option of submitted) {
      if (option.id === "") continue;
      const stored = existingById.get(option.id);
      if (stored === undefined) continue;
      if ((stored.answer_text ?? "") !== option.answer_text) continue;
      if (
        (stored.theological_label ?? "") === option.theological_label &&
        (stored.description ?? null) === option.description
      ) {
        continue;
      }
      statements.push(
        env.DB.prepare(
          "UPDATE answer_options SET answer_text = ?, theological_label = ?, description = ? WHERE id = ?",
        ).bind(option.answer_text, option.theological_label, option.description, option.id),
      );
    }

    // Rewrite every selected-answer cell that mentions a renamed option.
    statements.push(
      ...(await selectionRenameStatements(env.DB, questionId, existing, merged)),
    );

    for (const option of removed) {
      statements.push(
        env.DB.prepare("DELETE FROM answer_scoring WHERE answer_id = ?").bind(option.id),
      );
      statements.push(
        env.DB.prepare("DELETE FROM answer_options WHERE id = ?").bind(option.id),
      );
    }

    const knownOptionIds = existing.map((option) => option.id);
    for (const option of submitted) {
      if (option.id !== "" && existingById.has(option.id)) continue;
      const optionId = nextOptionId(questionId, knownOptionIds);
      knownOptionIds.push(optionId);
      statements.push(
        env.DB.prepare(
          "INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)",
        ).bind(optionId, questionId, option.answer_text, option.theological_label, option.description),
      );
      statements.push(scoringInsert(env.DB, optionId));
    }
  }

  // One D1 batch = one SQLite transaction: a partial save is impossible.
  await env.DB.batch(statements);

  const saved = (await loadQuestion(env.DB, questionId)) as QuestionRow;
  const savedOptions = await loadOptions(env.DB, questionId);
  const savedValidation = validateQuestion(questionRecord(saved, savedOptions), context);

  return json(
    {
      ok: true,
      record: payload(saved, savedOptions, savedValidation),
      errors: [],
      warnings: savedValidation.warnings,
    },
    200,
    headers,
  );
}

/** POST /api/admin/questions */
export async function handleCreateAdminQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
): Promise<Response> {
  return saveQuestion(request, env, headers, null);
}

/** PATCH /api/admin/questions/:id */
export async function handleSaveAdminQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  return saveQuestion(request, env, headers, id);
}

/** Read a JSON object body, or the 400 the admin UI already knows how to show. */
async function readJsonObject(
  request: Request,
  headers: HeadersInit,
): Promise<Record<string, unknown> | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "The request body must be JSON." }, 400, headers);
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }
  return body as Record<string, unknown>;
}

/**
 * PATCH /api/admin/questions/:id/options/:answerId/scoring
 *
 * One statement writes the twelve columns; the pairing row is created when it
 * is missing, so an option the slice 2 save skipped still becomes editable.
 * Nothing else is written: the precompute is a separate step and
 * denomination_selected_options is not touched here.
 */
export async function handleSaveOptionScoring(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  questionId: string,
  answerId: string,
): Promise<Response> {
  const question = await loadQuestion(env.DB, questionId);
  if (question === null) {
    return json({ ok: false, error: `Question ${questionId} was not found.` }, 404, headers);
  }
  const option = await env.DB
    .prepare("SELECT id FROM answer_options WHERE id = ? AND question_id = ?")
    .bind(answerId, questionId)
    .first<{ id: string }>();
  if (option === null || option === undefined) {
    return json(
      { ok: false, error: `Option ${answerId} was not found on question ${questionId}.` },
      404,
      headers,
    );
  }

  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;

  const raw = body.axes;
  const axes =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  const parsed = validateScoring({ answer_id: answerId, axes }, { mode: "answer" });
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }

  const values = axisValues(axes as Record<string, unknown>);
  const columns = ["answer_id", ...AXIS_KEYS];
  await env.DB
    .prepare(
      `INSERT OR REPLACE INTO answer_scoring (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`,
    )
    .bind(answerId, ...AXIS_KEYS.map((axis) => values[axis]))
    .run();

  const stored = await env.DB
    .prepare(`SELECT answer_id, ${AXIS_KEYS.join(', ')} FROM answer_scoring WHERE answer_id = ?`)
    .bind(answerId)
    .first<Record<string, unknown>>();

  return json(
    {
      ok: true,
      record: {
        answer_id: answerId,
        question_id: questionId,
        scoring: stored === null || stored === undefined ? null : scoringVector(stored),
      },
      errors: [],
      warnings: parsed.warnings,
    },
    200,
    headers,
  );
}

/**
 * PATCH /api/admin/questions/:id/scoring
 *
 * The matrix save: every option the question has, in one request. The matrix
 * must name every existing option — omitting one is a 422 rather than a silent
 * stale row — and unknown option ids are refused rather than inventing a row.
 * One env.DB.batch writes all twelve columns for every option, and nothing is
 * written unless every row validated.
 */
export async function handleSaveQuestionMatrix(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  questionId: string,
): Promise<Response> {
  const question = await loadQuestion(env.DB, questionId);
  if (question === null) {
    return json({ ok: false, error: `Question ${questionId} was not found.` }, 404, headers);
  }
  const existing = await loadOptions(env.DB, questionId);

  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;

  const raw = body.options;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return json(
      {
        ok: false,
        errors: [
          {
            row: 1,
            column: "options",
            rule: "scoring_matrix_shape",
            message: "options must be an object keyed by answer id",
          },
        ],
        warnings: [],
      },
      422,
      headers,
    );
  }

  const submitted = raw as Record<string, unknown>;
  const known = new Set(existing.map((option) => option.id));
  const errors: RuleFinding[] = [];
  const warnings: RuleFinding[] = [];
  const values = new Map<string, Record<string, number | null>>();

  existing.forEach((option, index) => {
    const row = index + 1;
    if (!Object.prototype.hasOwnProperty.call(submitted, option.id)) {
      errors.push({
        row,
        column: option.id,
        rule: "scoring_option_missing",
        message: `option ${option.id} is missing from the submitted matrix`,
      });
      return;
    }
    const axes = submitted[option.id];
    const parsed = validateScoring(
      { answer_id: option.id, axes: axes as Record<string, unknown> },
      { mode: "answer", row },
    );
    errors.push(...(parsed.errors as RuleFinding[]));
    warnings.push(...(parsed.warnings as RuleFinding[]));
    if (parsed.ok) {
      values.set(option.id, axisValues(axes as Record<string, unknown>));
    }
  });

  for (const key of Object.keys(submitted)) {
    if (known.has(key)) continue;
    errors.push({
      row: existing.length + 1,
      column: key,
      rule: "scoring_option_unknown",
      message: `option ${key} is not an option of question ${questionId}`,
    });
  }

  if (errors.length > 0) {
    return json({ ok: false, errors, warnings }, 422, headers);
  }

  const columns = ["answer_id", ...AXIS_KEYS];
  const updates = AXIS_KEYS.map((axis) => `${axis} = excluded.${axis}`).join(", ");
  await env.DB.batch(
    existing.map((option) => {
      const row = values.get(option.id) as Record<string, number | null>;
      return env.DB
        .prepare(
          `INSERT INTO answer_scoring (${columns.join(", ")})
           VALUES (${columns.map(() => "?").join(", ")})
           ON CONFLICT(answer_id) DO UPDATE SET ${updates}`,
        )
        .bind(option.id, ...AXIS_KEYS.map((axis) => row[axis]));
    }),
  );

  const stored = await loadOptions(env.DB, questionId);
  return json(
    {
      ok: true,
      record: {
        question_id: questionId,
        options: stored.map((option) => ({
          answer_id: option.id,
          answer_text: option.answer_text,
          scoring: option.scoring,
        })),
      },
      errors: [],
      warnings,
    },
    200,
    headers,
  );
}

/**
 * PATCH /api/admin/questions/:id/hidden
 *
 * Upserts the single hidden-dimensions row. An absent row is created on the
 * first save — that is the editor's Add button — and an existing one is
 * replaced wholesale, so a cleared axis cannot survive as a stale value.
 */
export async function handleSaveHiddenDimensions(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  questionId: string,
): Promise<Response> {
  const question = await loadQuestion(env.DB, questionId);
  if (question === null) {
    return json({ ok: false, error: `Question ${questionId} was not found.` }, 404, headers);
  }

  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;

  const raw = body.axes;
  const axes =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  const parsed = validateScoring({ question_id: questionId, axes }, { mode: "hidden" });
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }

  const values = axisValues(axes as Record<string, unknown>);
  const columns = ["question_id", ...AXIS_KEYS];
  const updates = AXIS_KEYS.map((axis) => `${axis} = excluded.${axis}`).join(', ');
  await env.DB
    .prepare(
      `INSERT INTO hidden_dimensions (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})
       ON CONFLICT(question_id) DO UPDATE SET ${updates}`,
    )
    .bind(questionId, ...AXIS_KEYS.map((axis) => values[axis]))
    .run();

  const hidden = await loadHiddenDimensions(env.DB, questionId);

  return json(
    {
      ok: true,
      record: { question_id: questionId, hidden_dimensions: hidden },
      errors: [],
      warnings: parsed.warnings,
    },
    200,
    headers,
  );
}

/** One changed field in a question import diff. denomination_id is always null. */
interface QuestionImportDiff {
  denomination_id: null;
  question_id: string;
  field: string;
  before: string | number | null;
  after: string | number | null;
}

/** Axis values -> answer_scoring columns (null for the N/A marker). */
function scoringUpsert(
  db: D1Database,
  optionId: string,
  values: Record<string, number | null>,
): D1PreparedStatement {
  const columns = ["answer_id", ...AXIS_KEYS];
  const updates = AXIS_KEYS.map((axis) => `${axis} = excluded.${axis}`).join(", ");
  return db
    .prepare(
      `INSERT INTO answer_scoring (${columns.join(", ")})
       VALUES (${columns.map(() => "?").join(", ")})
       ON CONFLICT(answer_id) DO UPDATE SET ${updates}`,
    )
    .bind(optionId, ...AXIS_KEYS.map((axis) => values[axis] ?? null));
}

/**
 * POST /api/admin/questions/:id/import — the question document (metadata,
 * options with their 12-axis vectors, the hidden-dimensions vector, optional
 * provenance).
 *
 * The dry run returns the diff and the shared validation result; the apply runs
 * the same validation and writes everything in one D1 batch. A missing
 * hidden-dimensions row is created; an option that denominations still select
 * cannot be removed here, exactly as in the batch editor.
 */
export async function handleImportQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;

  const current = await loadQuestion(env.DB, id);
  if (current === null) {
    return json({ ok: false, error: `Question ${id} was not found.` }, 404, headers);
  }
  const [existing, categories, storedHidden] = await Promise.all([
    loadOptions(env.DB, id),
    loadCategories(env.DB),
    loadHiddenDimensions(env.DB, id),
  ]);
  const context = validationContext(categories);
  const existingById = new Map(existing.map((option) => [option.id, option]));
  const errors: RuleFinding[] = [];

  interface ImportedOption {
    id: string;
    answer_text: string;
    theological_label: string;
    description: string | null;
    axes: Record<string, unknown> | null;
    values: Record<string, number | null> | null;
  }

  let submitted: ImportedOption[] | null = null;
  if (body.options !== undefined) {
    if (!Array.isArray(body.options)) {
      return json({ ok: false, error: "options must be an array." }, 400, headers);
    }
    submitted = [];
    body.options.forEach((entry, index) => {
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
        errors.push({
          row: index + 1,
          column: "options",
          rule: "option_shape",
          message: "each option must be an object",
        });
        return;
      }
      const option = entry as Record<string, unknown>;
      const axes =
        option.axes !== null && typeof option.axes === "object" && !Array.isArray(option.axes)
          ? (option.axes as Record<string, unknown>)
          : null;
      let values: Record<string, number | null> | null = null;
      if (axes !== null) {
        const parsed = validateScoring(
          { answer_id: textOrNull(option.id) ?? "(new option)", axes },
          { mode: "answer", row: index + 1 },
        );
        errors.push(...(parsed.errors as RuleFinding[]));
        if (parsed.ok) values = axisValues(axes);
      }
      submitted!.push({
        id: textOrNull(option.id) ?? "",
        answer_text: String(option.answer_text ?? "").trim(),
        theological_label: String(option.theological_label ?? "").trim(),
        description: textOrNull(option.description),
        axes,
        values,
      });
    });
  }

  const knownOptionIds = existing.map((option) => option.id);
  const merged = (submitted === null
    ? existing.map((option) => ({
        id: option.id,
        answer_text: option.answer_text ?? "",
        theological_label: option.theological_label ?? "",
        description: option.description,
        axes: null as Record<string, unknown> | null,
        values: null as Record<string, number | null> | null,
        scoring: option.scoring,
      }))
    : submitted.map((option) => {
        const stored = option.id === "" ? undefined : existingById.get(option.id);
        let optionId = stored?.id ?? option.id;
        if (!stored) {
          optionId = nextOptionId(id, knownOptionIds);
          knownOptionIds.push(optionId);
        }
        return {
          id: optionId,
          answer_text: option.answer_text,
          theological_label: option.theological_label,
          description: option.description,
          axes: option.axes,
          values: option.values,
          scoring: stored?.scoring ?? null,
        };
      }));

  const record = {
    id,
    category_code:
      body.category_code === undefined
        ? current.category_code ?? ""
        : textOrNull(body.category_code) ?? "",
    full_text:
      body.full_text === undefined
        ? current.full_text ?? ""
        : String(body.full_text ?? "").trim(),
    priority_score:
      body.priority_score === undefined
        ? current.priority_score ?? null
        : body.priority_score === ""
          ? null
          : Number.isFinite(Number(body.priority_score))
            ? Number(body.priority_score)
            : String(body.priority_score),
    include_quick: modeValue(body.include_quick, current.include_quick ?? null),
    display_order_quick:
      body.display_order_quick === undefined
        ? current.display_order_quick ?? null
        : numberOrNull(body.display_order_quick),
    include_standard: modeValue(body.include_standard, current.include_standard ?? null),
    display_order_standard:
      body.display_order_standard === undefined
        ? current.display_order_standard ?? null
        : numberOrNull(body.display_order_standard),
    include_deep: modeValue(body.include_deep, current.include_deep ?? null),
    display_order_deep:
      body.display_order_deep === undefined
        ? current.display_order_deep ?? null
        : numberOrNull(body.display_order_deep),
    options: merged.map((option) => ({
      id: option.id,
      answer_text: option.answer_text,
      theological_label: option.theological_label,
      description: option.description,
      scoring: option.values ?? option.scoring,
    })),
  };

  const validation = validateQuestion(record, context);
  errors.push(...(validation.errors as RuleFinding[]));

  let hiddenValues: Record<string, number | null> | null = null;
  let hiddenWarnings: RuleFinding[] = [];
  if (body.hidden !== undefined) {
    const axes =
      body.hidden !== null && typeof body.hidden === "object" && !Array.isArray(body.hidden)
        ? (body.hidden as Record<string, unknown>)
        : null;
    const parsed = validateScoring({ question_id: id, axes }, { mode: "hidden" });
    errors.push(...(parsed.errors as RuleFinding[]));
    hiddenWarnings = parsed.warnings as RuleFinding[];
    if (parsed.ok) hiddenValues = axisValues(axes as Record<string, unknown>);
  }

  const sources: Array<Record<string, unknown>> = [];
  if (body.sources !== undefined) {
    if (!Array.isArray(body.sources)) {
      return json({ ok: false, error: "sources must be an array." }, 400, headers);
    }
    body.sources.forEach((entry, index) => {
      const source = (entry ?? {}) as Record<string, unknown>;
      const result = validateSourceRef(source, { row: index + 1 });
      errors.push(...(result.errors as RuleFinding[]));
      if (result.ok) sources.push(source);
    });
  }

  if (errors.length > 0) {
    return json(
      { ok: false, errors, warnings: [...validation.warnings, ...hiddenWarnings] },
      422,
      headers,
    );
  }

  let sourceDiff: SourceDiffEntry[] = [];
  if (body.sources !== undefined) {
    const storedSources = await env.DB.prepare(
      `SELECT table_name, row_id, field_name, citation_text, url, retrieved_at
         FROM source_refs
        WHERE row_id = ? OR substr(row_id, 1, ?) = ?`,
    )
      .bind(id, id.length + 1, `${id}_`)
      .all();
    sourceDiff = buildSourceDiff(
      (storedSources.results ?? []).map((row) => sourceSnapshot(row as Record<string, unknown>)),
      sources.map(sourceSnapshot),
    );
  }

  const diff: QuestionImportDiff[] = [];
  const pushDiff = (
    field: string,
    before: string | number | null,
    after: string | number | null,
  ) => {
    if ((before ?? "") !== (after ?? "")) {
      diff.push({ denomination_id: null, question_id: id, field, before: before ?? null, after: after ?? null });
    }
  };
  pushDiff("category_code", current.category_code ?? null, record.category_code);
  pushDiff("full_text", current.full_text ?? null, record.full_text);
  pushDiff("priority_score", current.priority_score ?? null, record.priority_score as number | string | null);
  pushDiff("include_quick", current.include_quick ?? null, record.include_quick as number | null);
  pushDiff("display_order_quick", current.display_order_quick ?? null, record.display_order_quick);
  pushDiff("include_standard", current.include_standard ?? null, record.include_standard as number | null);
  pushDiff("display_order_standard", current.display_order_standard ?? null, record.display_order_standard);
  pushDiff("include_deep", current.include_deep ?? null, record.include_deep as number | null);
  pushDiff("display_order_deep", current.display_order_deep ?? null, record.display_order_deep);

  if (submitted !== null) {
    for (const option of merged) {
      const stored = existingById.get(option.id);
      const prefix = `options[${option.id}]`;
      pushDiff(`${prefix}.answer_text`, stored?.answer_text ?? null, option.answer_text);
      pushDiff(`${prefix}.theological_label`, stored?.theological_label ?? null, option.theological_label);
      pushDiff(`${prefix}.description`, stored?.description ?? null, option.description);
      if (option.values !== null) {
        for (const axis of AXIS_KEYS) {
          pushDiff(
            `${prefix}.axes.${axis}`,
            stored?.scoring?.[axis] ?? null,
            option.values[axis] ?? null,
          );
        }
      }
    }
    const kept = new Set(merged.map((option) => option.id));
    for (const option of existing) {
      if (!kept.has(option.id)) {
        diff.push({
          denomination_id: null,
          question_id: id,
          field: `options[${option.id}]`,
          before: option.answer_text ?? null,
          after: null,
        });
      }
    }
  }

  if (hiddenValues !== null) {
    for (const axis of AXIS_KEYS) {
      pushDiff(`hidden.${axis}`, storedHidden?.[axis] ?? null, hiddenValues[axis] ?? null);
    }
  } else if (body.hidden === null && storedHidden !== null) {
    for (const axis of AXIS_KEYS) {
      pushDiff(`hidden.${axis}`, storedHidden[axis] ?? null, null);
    }
  }

  if (body.dry_run === true) {
    return json(
      {
        ok: true,
        dry_run: true,
        diff,
        source_diff: sourceDiff,
        errors: [],
        warnings: [...validation.warnings, ...hiddenWarnings],
      },
      200,
      headers,
    );
  }

  const statements: D1PreparedStatement[] = [];
  statements.push(questionUpsert(env.DB, record));

  if (submitted !== null) {
    const kept = new Set(merged.map((option) => option.id));
    const removed = existing.filter((option) => !kept.has(option.id));
    if (removed.length > 0) {
      const withIds = await hasSelectionIds(env.DB);
      const allSelections = await loadSelections(env.DB, withIds);
      const selections = allSelections.filter((selection) => selection.question_id === id);
      const oldTexts = existing
        .map((option) => option.answer_text ?? "")
        .filter((text) => text !== "");
      const optionRefs = existing.map((option) => ({ id: option.id, answer_text: option.answer_text }));
      const inUse: RuleFinding[] = [];
      for (const option of removed) {
        const answerText = option.answer_text ?? "";
        const owners = selections
          .filter((selection) => {
            if (rowOptionIds(selection, optionRefs).includes(option.id)) return true;
            return selectionParts(String(selection.answer_text ?? ""), oldTexts).includes(answerText);
          })
          .map((selection) => selection.denomination_id);
        if (owners.length === 0) continue;
        inUse.push({
          row: existing.indexOf(option) + 2,
          column: "answer_options",
          rule: "answer_option_in_use",
          message: `answer option ${preview(answerText)} is selected by ${owners.length} denomination answer(s): ${owners.join(", ")}; reassign those answers before removing it`,
        });
      }
      if (inUse.length > 0) {
        return json(
          { ok: false, errors: inUse, warnings: [...validation.warnings, ...hiddenWarnings] },
          422,
          headers,
        );
      }
      for (const option of removed) {
        statements.push(
          env.DB.prepare("DELETE FROM answer_scoring WHERE answer_id = ?").bind(option.id),
        );
        statements.push(env.DB.prepare("DELETE FROM answer_options WHERE id = ?").bind(option.id));
      }
    }

    for (const option of merged) {
      if (existingById.has(option.id)) {
        statements.push(
          env.DB.prepare(
            "UPDATE answer_options SET answer_text = ?, theological_label = ?, description = ? WHERE id = ?",
          ).bind(option.answer_text, option.theological_label, option.description, option.id),
        );
      } else {
        statements.push(
          env.DB.prepare(
            "INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)",
          ).bind(option.id, id, option.answer_text, option.theological_label, option.description),
        );
      }
      if (option.values !== null) {
        statements.push(scoringUpsert(env.DB, option.id, option.values));
      } else if (!existingById.has(option.id)) {
        statements.push(scoringInsert(env.DB, option.id));
      }
    }
    // Keep the denormalised selected-answer text in step with renamed options,
    // the same cascade the editor save performs.
    statements.push(...(await selectionRenameStatements(env.DB, id, existing, merged)));
  }

  if (hiddenValues !== null) {
    const columns = ["question_id", ...AXIS_KEYS];
    const updates = AXIS_KEYS.map((axis) => `${axis} = excluded.${axis}`).join(", ");
    statements.push(
      env.DB.prepare(
        `INSERT INTO hidden_dimensions (${columns.join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})
         ON CONFLICT(question_id) DO UPDATE SET ${updates}`,
      ).bind(id, ...AXIS_KEYS.map((axis) => hiddenValues![axis] ?? null)),
    );
  } else if (body.hidden === null) {
    statements.push(
      env.DB.prepare("DELETE FROM hidden_dimensions WHERE question_id = ?").bind(id),
    );
  }

  if (body.sources !== undefined) {
    statements.push(
      env.DB.prepare(
        "DELETE FROM source_refs WHERE row_id = ? OR substr(row_id, 1, ?) = ?",
      ).bind(id, id.length + 1, `${id}_`),
    );
    for (const source of sources) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO source_refs
             (table_name, row_id, field_name, citation_text, url, retrieved_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(
          String(source.table_name),
          String(source.row_id),
          source.field_name === null || source.field_name === undefined ? null : String(source.field_name),
          String(source.citation_text),
          source.url === null || source.url === undefined ? null : String(source.url),
          source.retrieved_at === null || source.retrieved_at === undefined
            ? null
            : String(source.retrieved_at),
        ),
      );
    }
  }

  await env.DB.batch(statements);

  const saved = (await loadQuestion(env.DB, id)) as QuestionRow;
  const savedOptions = await loadOptions(env.DB, id);
  const savedValidation = validateQuestion(questionRecord(saved, savedOptions), context);

  return json(
    {
      ok: true,
      dry_run: false,
      diff,
      source_diff: sourceDiff,
      errors: [],
      warnings: [...savedValidation.warnings],
      record: payload(saved, savedOptions, savedValidation),
    },
    200,
    headers,
  );
}
