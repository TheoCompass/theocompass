// Admin question editor — slice 2.
//
// The rules live in shared/rules and are imported here and in the form, so the
// browser's client-side check and this server-side check cannot drift. This
// module owns only D1 I/O: the list payload, one question with its options, and
// the atomic save (question row, option diff, scoring rows, and the
// denomination_selected_options cascade).
//
// The 12-axis vectors are written as zeros for a new option and are otherwise
// left alone: slice 3 owns scoring. `hidden_dimensions` is never touched.

import {
  AXIS_KEYS,
  MODE_FLAGS,
  isScoringFilled,
  validateQuestion,
} from "../../shared/rules/index.js";
import { splitMultiSelect } from "../../shared/rules/answers.js";
import { preview } from "../../shared/rules/text.js";

import type { AdminEnv } from "./admin-denominations";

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
  return options.some((option) => option.scoring !== null && !isScoringFilled(option.scoring));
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
  const [question, options, categories] = await Promise.all([
    loadQuestion(env.DB, id),
    loadOptions(env.DB, id),
    loadCategories(env.DB),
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
      record: payload(question, options, validation),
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
    const selectionResult = await env.DB.prepare(
      `SELECT denomination_id, question_id, answer_text
         FROM denomination_selected_options
        WHERE question_id = ?
        ORDER BY denomination_id`,
    )
      .bind(id)
      .all<StoredSelection>();
    const selections = (selectionResult.results ?? []) as StoredSelection[];
    const oldTexts = existing
      .map((option) => option.answer_text ?? "")
      .filter((text) => text !== "");
    for (const option of removed) {
      const answerText = option.answer_text ?? "";
      if (answerText === "") continue;
      const owners = selections
        .filter((selection) =>
          selectionParts(String(selection.answer_text ?? ""), oldTexts).includes(answerText),
        )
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
    /** Old answer text -> new answer text, for the multi-select cascade. */
    const renames = new Map<string, string>();
    for (const option of submitted) {
      if (option.id === "") continue;
      const stored = existingById.get(option.id);
      if (stored === undefined) continue;
      const oldText = stored.answer_text ?? "";
      if (oldText === option.answer_text) continue;
      if (oldText !== "") renames.set(oldText, option.answer_text);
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

    // Rewrite every selected-answer cell that mentions a renamed option. The
    // splitter uses the question's own option list, so a text containing a
    // comma is never broken apart.
    if (renames.size > 0) {
      const oldTexts = existing
        .map((option) => option.answer_text ?? "")
        .filter((text) => text !== "");
      const selectionResult = await env.DB.prepare(
        `SELECT denomination_id, question_id, answer_text
           FROM denomination_selected_options
          WHERE question_id = ?
          ORDER BY denomination_id`,
      )
        .bind(id)
        .all<StoredSelection>();
      const rewrites = new Map<string, string>();
      for (const selection of (selectionResult.results ?? []) as StoredSelection[]) {
        const raw = String(selection.answer_text ?? "");
        if (raw === "") continue;
        const parts = selectionParts(raw, oldTexts);
        let changed = false;
        const next = parts.map((part) => {
          const replacement = renames.get(part);
          if (replacement === undefined) return part;
          changed = true;
          return replacement;
        });
        if (changed) rewrites.set(raw, next.join(", "));
      }
      for (const [oldRaw, newRaw] of rewrites) {
        statements.push(
          env.DB.prepare(
            "UPDATE denomination_selected_options SET answer_text = ? WHERE question_id = ? AND answer_text = ?",
          ).bind(newRaw, id, oldRaw),
        );
      }
    }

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
