import {
  AXIS_KEYS,
  MODE_FLAGS,
  isAxisNA,
  isScoringFilled,
  scoringVector,
} from "../../shared/rules/index.js";
import type {
  AxisScores,
  OptionRow,
  OptionWithScoring,
  QuestionPayload,
  QuestionRecord,
  QuestionRow,
  QuestionUpsertRow,
  RuleFinding,
  ValidationSummary,
} from "./admin-questions-types";
export function summarize(result: { errors: unknown[]; warnings: unknown[] }): ValidationSummary {
  const first = (finding: unknown): string | null =>
    typeof finding === "object" && finding !== null && "message" in finding
      ? String((finding as { message: unknown }).message)
      : null;
  return {
    ok: result.errors.length === 0,
    error_count: result.errors.length,
    warning_count: result.warnings.length,
    first_error: first(result.errors[0]),
    first_warning: first(result.warnings[0]),
  };
}
export async function loadCategories(db: D1Database): Promise<string[]> {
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
export function scoringFromRow(row: Record<string, unknown>): AxisScores {
  const keys = Object.keys(row);
  const values: AxisScores = {};
  for (const axis of AXIS_KEYS) {
    const key = keys.find((name) => name.toLowerCase() === axis.toLowerCase());
    const raw = key === undefined ? undefined : row[key];
    values[axis] = raw === null || raw === undefined ? null : Number(raw);
  }
  return values;
}
export function axisValues(axes: Record<string, unknown>): AxisScores {
  const keys = Object.keys(axes);
  const values: AxisScores = {};
  for (const canonical of AXIS_KEYS) {
    const key = keys.find((name) => name.toLowerCase() === canonical.toLowerCase());
    const raw = key === undefined ? null : axes[key];
    values[canonical] = isAxisNA(raw) ? null : Number(String(raw).trim());
  }
  return values;
}
export async function loadOptions(db: D1Database, questionId: string): Promise<OptionWithScoring[]> {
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
export async function loadHiddenDimensions(
  db: D1Database,
  questionId: string,
): Promise<AxisScores | null> {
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
export async function loadQuestion(db: D1Database, id: string): Promise<QuestionRow | null> {
  return db
    .prepare(
      `SELECT id, category_code, priority_score, full_text, include_quick,
              display_order_quick, include_standard, display_order_standard,
              include_deep, display_order_deep
         FROM questions
        WHERE id = ?`,
    )
    .bind(id)
    .first<QuestionRow>();
}
export function questionRecord(row: QuestionRow, options: OptionWithScoring[]): QuestionRecord {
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
export function scoredCount(options: OptionWithScoring[]): number {
  return options.filter((option) => isScoringFilled(option.scoring)).length;
}
export function needsScoring(options: OptionWithScoring[]): boolean {
  return options.some((option) => option.scoring === null || !isScoringFilled(option.scoring));
}
export function payload(
  row: QuestionRow,
  options: OptionWithScoring[],
  validation: { errors: unknown[]; warnings: unknown[] },
): QuestionPayload {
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
export function validationContext(categories: string[]) {
  return { categories, modes: MODE_FLAGS };
}
function nextSequentialId(prefix: string, existingIds: string[]): string {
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
export function nextQuestionId(category: string, existingIds: string[]): string {
  return nextSequentialId(`${category}_`, existingIds);
}
export function nextOptionId(questionId: string, existingIds: string[]): string {
  return nextSequentialId(`${questionId}_A`, existingIds);
}
const QUESTION_COLUMNS = [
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
] as const;
export function questionUpsert(db: D1Database, row: QuestionUpsertRow): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO questions (${QUESTION_COLUMNS.join(", ")})
       VALUES (${QUESTION_COLUMNS.map(() => "?").join(", ")})
       ON CONFLICT(id) DO UPDATE SET ${QUESTION_COLUMNS.filter((column) => column !== "id")
         .map((column) => `${column} = excluded.${column}`)
         .join(", ")}`,
    )
    .bind(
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
    );
}
const AXIS_UPDATES = AXIS_KEYS.map((axis) => `${axis} = excluded.${axis}`).join(", ");
function scoringUpsertSql(table: "answer_scoring" | "hidden_dimensions", key: string): string {
  const columns = [key, ...AXIS_KEYS];
  return `INSERT INTO ${table} (${columns.join(", ")})
          VALUES (${columns.map(() => "?").join(", ")})
          ON CONFLICT(${key}) DO UPDATE SET ${AXIS_UPDATES}`;
}
const SCORING_UPSERT_SQL = scoringUpsertSql("answer_scoring", "answer_id");
const HIDDEN_UPSERT_SQL = scoringUpsertSql("hidden_dimensions", "question_id");
export function scoringInsert(db: D1Database, optionId: string): D1PreparedStatement {
  const columns = ["answer_id", ...AXIS_KEYS];
  return db
    .prepare(
      `INSERT INTO answer_scoring (${columns.join(", ")})
       VALUES (${columns.map(() => "?").join(", ")})`,
    )
    .bind(optionId, ...AXIS_KEYS.map(() => 0));
}
export function scoringUpsert(
  db: D1Database,
  optionId: string,
  values: AxisScores,
): D1PreparedStatement {
  return db
    .prepare(SCORING_UPSERT_SQL)
    .bind(optionId, ...AXIS_KEYS.map((axis) => values[axis] ?? null));
}
export function hiddenUpsert(
  db: D1Database,
  questionId: string,
  values: AxisScores,
): D1PreparedStatement {
  return db
    .prepare(HIDDEN_UPSERT_SQL)
    .bind(questionId, ...AXIS_KEYS.map((axis) => values[axis] ?? null));
}
