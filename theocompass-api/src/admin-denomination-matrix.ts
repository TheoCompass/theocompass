// Admin denomination matrix — slice 5.
//
// The matrix is a filtered view of denominations x questions. Filtering runs
// here, not in the browser: the same predicates that build the GET payload also
// guard the PATCH, so a save can only touch a cell the author was actually shown.
//
// One cell is (answer option, certainty, tolerance). The option text is derived
// from `answer_options` on the server and never accepted from the client; the
// answer row is upserted on the (denomination_id, question_id) primary key, and
// the selected-option row is replaced because that table has no unique key.

import { CERTAINTY_LABELS, TOLERANCE_LABELS, isActive } from "../../shared/rules/index.js";

import type { AdminEnv } from "./admin-denominations";
import {
  hasSelectionIds,
  idsAnswerText,
  loadSelections,
  rowOptionIds,
  selectionInsert,
  type SelectionRow,
} from "./selected-options";

const MODES = ["quick", "standard", "deep", "all"] as const;
type MatrixMode = (typeof MODES)[number];

interface DenominationRow {
  id: string;
  name: string | null;
  family: string | null;
  is_active: number | null;
}

interface MatrixQuestionRow {
  id: string;
  category_code: string | null;
  full_text: string | null;
  include_quick: number | null;
  include_standard: number | null;
  include_deep: number | null;
  display_order_quick: number | null;
  display_order_standard: number | null;
  display_order_deep: number | null;
}

interface OptionRow {
  id: string;
  question_id: string;
  answer_text: string | null;
}

interface AnswerRow {
  denomination_id: string;
  question_id: string;
  certainty: string | null;
  tolerance: string | null;
}

export interface MatrixFilter {
  mode: MatrixMode;
  category: string;
  qtext: string;
  active: boolean;
  family: string;
  name: string;
  /** Exact denomination id, used by /admin/denominations/[id]?tab=matrix. */
  denomination: string;
}

export interface MatrixCell {
  denomination_id: string;
  question_id: string;
  answer_text: string;
  option_id: string | null;
  certainty: string | null;
  tolerance: string | null;
  matched: boolean;
}

export interface MatrixWarning {
  denomination_id: string;
  question_id: string;
  answer_text: string;
  rule: string;
  message: string;
}

export interface MatrixCellError {
  denomination_id: string;
  question_id: string;
  rule: string;
  message: string;
}

interface MatrixContext {
  denominations: DenominationRow[];
  questions: MatrixQuestionRow[];
  optionsByQuestion: Map<string, OptionRow[]>;
  answerByCell: Map<string, AnswerRow>;
  selectionsByCell: Map<string, SelectionRow[]>;
  /** True once migration 0010's reference columns exist. */
  withIds: boolean;
}

function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...(headers as Record<string, string>), "content-type": "application/json" },
  });
}

function cellKey(denominationId: string, questionId: string): string {
  return `${denominationId}\u0000${questionId}`;
}

function trimmed(value: unknown): string {
  return String(value ?? "").trim();
}

function firstString(params: URLSearchParams, names: string[]): string {
  for (const name of names) {
    const value = params.get(name);
    if (value !== null && value.trim() !== "") return value.trim();
  }
  return "";
}

function flagValue(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const flag = String(value).trim().toLowerCase();
  if (flag === "all" || flag === "any") return false;
  return flag === "1" || flag === "true" || flag === "yes" || flag === "active";
}

/** Read the filter from a URL (GET) or from the PATCH body's `filter` object. */
export function parseMatrixFilter(
  source: URLSearchParams | Record<string, unknown> | undefined,
): { filter: MatrixFilter; error: string | null } {
  const get = (names: string[]): string => {
    if (source === undefined) return "";
    if (source instanceof URLSearchParams) return firstString(source, names);
    for (const name of names) {
      const value = source[name];
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        return String(value).trim();
      }
    }
    return "";
  };
  const rawMode = get(["mode"]).toLowerCase() || "quick";
  const mode = (MODES as readonly string[]).includes(rawMode) ? (rawMode as MatrixMode) : null;
  if (mode === null) return { filter: {} as MatrixFilter, error: `Unknown mode ${JSON.stringify(rawMode)}.` };
  const rawActive = get(["active"]);
  const filter: MatrixFilter = {
    mode,
    category: get(["category"]).toUpperCase(),
    qtext: get(["qtext", "qq", "question"]),
    active: flagValue(rawActive === "" ? undefined : rawActive, true),
    family: get(["family"]),
    name: get(["q", "name"]),
    denomination: get(["denomination", "denomination_id"]),
  };
  return { filter, error: null };
}

function denominationMatchesRow(row: DenominationRow, filter: MatrixFilter): boolean {
  if (filter.denomination !== "" && row.id !== filter.denomination) return false;
  if (filter.active && !isActive(row.is_active)) return false;
  if (filter.family !== "" && trimmed(row.family).toLowerCase() !== filter.family.toLowerCase()) {
    return false;
  }
  if (filter.name !== "" && !trimmed(row.name).toLowerCase().includes(filter.name.toLowerCase())) {
    return false;
  }
  return true;
}

function questionMatchesColumn(question: MatrixQuestionRow, filter: MatrixFilter): boolean {
  if (filter.mode !== "all") {
    const column = `include_${filter.mode}` as "include_quick" | "include_standard" | "include_deep";
    if (question[column] !== 1) return false;
  }
  if (filter.category !== "" && trimmed(question.category_code).toUpperCase() !== filter.category) {
    return false;
  }
  if (
    filter.qtext !== "" &&
    !trimmed(question.full_text).toLowerCase().includes(filter.qtext.toLowerCase())
  ) {
    return false;
  }
  return true;
}

function columnOrder(question: MatrixQuestionRow, mode: MatrixMode): number {
  if (mode === "all") return Number.MAX_SAFE_INTEGER;
  const key = `display_order_${mode}` as
    | "display_order_quick"
    | "display_order_standard"
    | "display_order_deep";
  const order = question[key];
  return typeof order === "number" ? order : Number.MAX_SAFE_INTEGER;
}

function sortedColumns(questions: MatrixQuestionRow[], mode: MatrixMode): MatrixQuestionRow[] {
  return [...questions].sort((left, right) => {
    const order = columnOrder(left, mode) - columnOrder(right, mode);
    if (order !== 0) return order;
    return left.id.localeCompare(right.id);
  });
}

async function loadMatrixContext(env: AdminEnv): Promise<MatrixContext> {
  const withIds = await hasSelectionIds(env.DB);
  const [denominations, questions, options, answers, selected] = await Promise.all([
    env.DB.prepare(
      "SELECT id, name, family, is_active FROM denominations ORDER BY id",
    ).all<DenominationRow>(),
    env.DB.prepare(
      "SELECT id, category_code, full_text, include_quick, include_standard, include_deep," +
        " display_order_quick, display_order_standard, display_order_deep FROM questions ORDER BY id",
    ).all<MatrixQuestionRow>(),
    env.DB.prepare("SELECT id, question_id, answer_text FROM answer_options ORDER BY id").all<OptionRow>(),
    env.DB.prepare(
      "SELECT denomination_id, question_id, certainty, tolerance FROM denomination_answers",
    ).all<AnswerRow>(),
    loadSelections(env.DB, withIds),
  ]);

  const optionsByQuestion = new Map<string, OptionRow[]>();
  for (const option of options.results ?? []) {
    const list = optionsByQuestion.get(option.question_id) ?? [];
    list.push(option);
    optionsByQuestion.set(option.question_id, list);
  }
  const answerByCell = new Map<string, AnswerRow>();
  for (const answer of answers.results ?? []) {
    answerByCell.set(cellKey(answer.denomination_id, answer.question_id), answer);
  }
  const selectionsByCell = new Map<string, SelectionRow[]>();
  for (const row of selected) {
    const key = cellKey(row.denomination_id, row.question_id);
    const list = selectionsByCell.get(key) ?? [];
    list.push(row);
    selectionsByCell.set(key, list);
  }
  return {
    denominations: denominations.results ?? [],
    questions: questions.results ?? [],
    optionsByQuestion,
    answerByCell,
    selectionsByCell,
    withIds,
  };
}

function buildCell(
  context: MatrixContext,
  denominationId: string,
  questionId: string,
): MatrixCell | null {
  const key = cellKey(denominationId, questionId);
  const answer = context.answerByCell.get(key);
  const rows = context.selectionsByCell.get(key) ?? [];
  if (answer === undefined && rows.length === 0) return null;
  const options = context.optionsByQuestion.get(questionId) ?? [];
  const optionTexts = options.map((option) => trimmed(option.answer_text));
  const texts: string[] = [];
  for (const row of rows) {
    const text = trimmed(row.answer_text);
    if (text !== "" && !texts.includes(text)) texts.push(text);
  }

  // A normalized reference wins over text: the joined multi-select cell that
  // used to look "unmatched" resolves to its option ids and is matched again.
  const ids: string[] = [];
  for (const row of rows) {
    for (const id of rowOptionIds(row, options)) {
      if (!ids.includes(id)) ids.push(id);
    }
  }
  if (ids.length > 0) {
    const display = idsAnswerText(ids, options);
    return {
      denomination_id: denominationId,
      question_id: questionId,
      answer_text: display === "" ? texts.join(", ") : display,
      option_id: ids.length === 1 ? ids[0] : null,
      certainty: answer?.certainty ?? null,
      tolerance: answer?.tolerance ?? null,
      matched: true,
    };
  }

  // Legacy rows: no reference columns, so fall back to exact text matching.
  const matched = texts.every((text) => optionTexts.includes(text));
  const single = texts.length === 1 ? texts[0] : null;
  const option =
    single === null
      ? undefined
      : options.find((candidate) => trimmed(candidate.answer_text) === single);
  return {
    denomination_id: denominationId,
    question_id: questionId,
    answer_text: texts.join(", "),
    option_id: option?.id ?? null,
    certainty: answer?.certainty ?? null,
    tolerance: answer?.tolerance ?? null,
    matched,
  };
}


function distinctSorted(values: string[]): string[] {
  return [...new Set(values.filter((value) => value !== ""))].sort((left, right) =>
    left.localeCompare(right),
  );
}

function unmatchedWarnings(cells: MatrixCell[]): MatrixWarning[] {
  return cells
    .filter((cell) => !cell.matched)
    .map((cell) => ({
      denomination_id: cell.denomination_id,
      question_id: cell.question_id,
      answer_text: cell.answer_text,
      rule: "matrix_unmatched_answer",
      message: `stored answer ${JSON.stringify(cell.answer_text)} for question ${cell.question_id} is not one of its current options`,
    }));
}

export async function handleGetDenominationMatrix(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const { filter, error } = parseMatrixFilter(url.searchParams);
  if (error !== null) return json({ ok: false, error }, 400, headers);

  const context = await loadMatrixContext(env);
  const rows = context.denominations.filter((row) => denominationMatchesRow(row, filter));
  const columns = sortedColumns(
    context.questions.filter((question) => questionMatchesColumn(question, filter)),
    filter.mode,
  );

  const cells: MatrixCell[] = [];
  for (const row of rows) {
    for (const column of columns) {
      const cell = buildCell(context, row.id, column.id);
      if (cell !== null) cells.push(cell);
    }
  }
  const options: Record<string, Array<{ id: string; answer_text: string }>> = {};
  for (const column of columns) {
    options[column.id] = (context.optionsByQuestion.get(column.id) ?? []).map((option) => ({
      id: option.id,
      answer_text: trimmed(option.answer_text),
    }));
  }

  return json(
    {
      ok: true,
      filter,
      rows: rows.map((row) => ({
        id: row.id,
        name: trimmed(row.name),
        family: trimmed(row.family),
        is_active: isActive(row.is_active),
      })),
      columns: columns.map((column) => ({
        id: column.id,
        category_code: trimmed(column.category_code),
        full_text: trimmed(column.full_text),
      })),
      cells,
      options,
      families: distinctSorted(context.denominations.map((row) => trimmed(row.family))),
      categories: distinctSorted(context.questions.map((question) => trimmed(question.category_code))),
      warnings: unmatchedWarnings(cells),
    },
    200,
    headers,
  );
}

interface ChangeInput {
  denomination_id: string;
  question_id: string;
  option_id: string;
  certainty: string;
  tolerance: string;
}

function readChanges(body: Record<string, unknown>):
  | { changes: ChangeInput[]; error: null }
  | { changes: null; error: string } {
  if (!Array.isArray(body.changes) || body.changes.length === 0) {
    return { changes: null, error: "changes must be a non-empty array." };
  }
  const changes: ChangeInput[] = [];
  for (const entry of body.changes) {
    if (entry === null || typeof entry !== "object") {
      return { changes: null, error: "Each change must be an object." };
    }
    const raw = entry as Record<string, unknown>;
    changes.push({
      denomination_id: trimmed(raw.denomination_id),
      question_id: trimmed(raw.question_id),
      option_id: trimmed(raw.option_id),
      certainty: trimmed(raw.certainty),
      tolerance: trimmed(raw.tolerance),
    });
  }
  return { changes, error: null };
}

export async function handleSaveDenominationMatrix(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (parsed === null || typeof parsed !== "object") throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Body must be a JSON object." }, 400, headers);
  }

  const parsedChanges = readChanges(body);
  if (parsedChanges.changes === null) {
    return json({ ok: false, error: parsedChanges.error }, 400, headers);
  }
  const changes = parsedChanges.changes;

  let filter: MatrixFilter | null = null;
  if (body.filter !== undefined) {
    if (body.filter === null || typeof body.filter !== "object") {
      return json({ ok: false, error: "filter must be an object." }, 400, headers);
    }
    const parsed = parseMatrixFilter(body.filter as Record<string, unknown>);
    if (parsed.error !== null) return json({ ok: false, error: parsed.error }, 400, headers);
    filter = parsed.filter;
  }

  const context = await loadMatrixContext(env);
  const denominationById = new Map(context.denominations.map((row) => [row.id, row]));
  const questionById = new Map(context.questions.map((row) => [row.id, row]));
  const errors: MatrixCellError[] = [];
  const seen = new Set<string>();
  for (const change of changes) {
    const denomination = denominationById.get(change.denomination_id);
    if (denomination === undefined) {
      errors.push({
        denomination_id: change.denomination_id,
        question_id: change.question_id,
        rule: "matrix_denomination_missing",
        message: `denomination ${JSON.stringify(change.denomination_id)} does not exist`,
      });
      continue;
    }
    const question = questionById.get(change.question_id);
    if (question === undefined) {
      errors.push({
        denomination_id: change.denomination_id,
        question_id: change.question_id,
        rule: "matrix_question_missing",
        message: `question ${JSON.stringify(change.question_id)} does not exist`,
      });
      continue;
    }
    const options = context.optionsByQuestion.get(question.id) ?? [];
    const option = options.find((candidate) => candidate.id === change.option_id);
    if (option === undefined) {
      errors.push({
        denomination_id: change.denomination_id,
        question_id: change.question_id,
        rule: "matrix_option_mismatch",
        message: `option ${JSON.stringify(change.option_id)} is not an option of question ${question.id}`,
      });
      continue;
    }
    if (!CERTAINTY_LABELS.includes(change.certainty as (typeof CERTAINTY_LABELS)[number])) {
      errors.push({
        denomination_id: change.denomination_id,
        question_id: change.question_id,
        rule: "matrix_certainty",
        message: `certainty ${JSON.stringify(change.certainty)} is not one of ${CERTAINTY_LABELS.join(", ")}`,
      });
    }
    if (!TOLERANCE_LABELS.includes(change.tolerance as (typeof TOLERANCE_LABELS)[number])) {
      errors.push({
        denomination_id: change.denomination_id,
        question_id: change.question_id,
        rule: "matrix_tolerance",
        message: `tolerance ${JSON.stringify(change.tolerance)} is not one of ${TOLERANCE_LABELS.join(", ")}`,
      });
    }
    if (filter !== null) {
      const rowVisible = denominationMatchesRow(denomination, filter);
      const columnVisible = questionMatchesColumn(question, filter);
      if (!rowVisible || !columnVisible) {
        errors.push({
          denomination_id: change.denomination_id,
          question_id: change.question_id,
          rule: "matrix_cell_outside_filter",
          message: `cell ${change.denomination_id}/${question.id} is outside the submitted filter`,
        });
      }
    }
    const key = cellKey(change.denomination_id, change.question_id);
    if (seen.has(key)) {
      errors.push({
        denomination_id: change.denomination_id,
        question_id: change.question_id,
        rule: "matrix_duplicate_cell",
        message: `cell ${change.denomination_id}/${change.question_id} appears more than once`,
      });
    }
    seen.add(key);
  }

  if (errors.length > 0) {
    return json({ ok: false, errors, warnings: [] }, 422, headers);
  }

  const statements: D1PreparedStatement[] = [];
  for (const change of changes) {
    const question = questionById.get(change.question_id) as MatrixQuestionRow;
    const options = context.optionsByQuestion.get(question.id) ?? [];
    const option = options.find((candidate) => candidate.id === change.option_id) as OptionRow;
    statements.push(
      env.DB.prepare(
        `INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(denomination_id, question_id) DO UPDATE SET
           certainty = excluded.certainty, tolerance = excluded.tolerance`,
      ).bind(change.denomination_id, change.question_id, change.certainty, change.tolerance),
    );
    statements.push(
      env.DB.prepare(
        "DELETE FROM denomination_selected_options WHERE denomination_id = ? AND question_id = ?",
      ).bind(change.denomination_id, change.question_id),
    );
    statements.push(
      selectionInsert(
        env.DB,
        context.withIds,
        change.denomination_id,
        change.question_id,
        [option.id],
        options,
      ),
    );
  }
  await env.DB.batch(statements);

  const warnings: MatrixWarning[] = [];
  if (filter !== null) {
    for (const denomination of context.denominations) {
      if (!denominationMatchesRow(denomination, filter)) continue;
      for (const question of context.questions) {
        if (!questionMatchesColumn(question, filter)) continue;
        if (seen.has(cellKey(denomination.id, question.id))) continue;
        const cell = buildCell(context, denomination.id, question.id);
        if (cell !== null && !cell.matched) warnings.push(...unmatchedWarnings([cell]));
      }
    }
  }

  return json({ ok: true, updated: changes.length, errors: [], warnings }, 200, headers);
}
