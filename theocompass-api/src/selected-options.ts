// Selected-option references — slice 6.
//
// `denomination_selected_options` now carries a normalized reference to
// `answer_options.id` next to the denormalized display text. The ids are the
// source of truth; the text is rebuilt on write. Rows written before migration
// 0010 have no ids, so every reader goes through the shared
// `selectedOptionIds()` fallback and every test database that predates the
// migration keeps working.

import { selectedOptionIds, selectedOptionText } from "../../shared/rules/index.js";

export interface SelectionRow {
  denomination_id: string;
  question_id: string;
  answer_text: string | null;
  answer_option_id?: string | null;
  answer_option_ids?: string | null;
}

export interface OptionRef {
  id: string;
  answer_text: string | null;
}

/** Whether the live database has migration 0010's reference columns. */
export async function hasSelectionIds(db: D1Database): Promise<boolean> {
  try {
    const info = await db
      .prepare("PRAGMA table_info(denomination_selected_options)")
      .all<{ name: string }>();
    const columns = (info.results ?? []).map((column) => column.name);
    return columns.includes("answer_option_id") && columns.includes("answer_option_ids");
  } catch {
    return false;
  }
}

/**
 * Load selected-option rows, with or without the reference columns.
 * @param db D1 binding.
 * @param withIds Result of {@link hasSelectionIds}.
 * @param denominationId Optional single denomination.
 */
export async function loadSelections(
  db: D1Database,
  withIds: boolean,
  denominationId?: string,
): Promise<SelectionRow[]> {
  const columns = withIds
    ? "denomination_id, question_id, answer_text, answer_option_id, answer_option_ids"
    : "denomination_id, question_id, answer_text";
  const filter = denominationId === undefined ? "" : " WHERE denomination_id = ?";
  const statement = db.prepare(
    `SELECT ${columns} FROM denomination_selected_options${filter} ORDER BY rowid`,
  );
  const bound = denominationId === undefined ? statement : statement.bind(denominationId);
  const result = await bound.all<SelectionRow>();
  return (result.results ?? []) as SelectionRow[];
}

/** Option ids selected by one stored row, falling back to its display text. */
export function rowOptionIds(row: SelectionRow, options: OptionRef[]): string[] {
  return selectedOptionIds(
    {
      answer_option_id: row.answer_option_id ?? null,
      answer_option_ids: row.answer_option_ids ?? null,
      answer_text: row.answer_text ?? "",
    },
    options.map((option) => ({ id: option.id, answer_text: option.answer_text ?? "" })),
  );
}

/** Display text for a set of ids, using the question's own option order. */
export function idsAnswerText(ids: string[], options: OptionRef[]): string {
  return selectedOptionText(
    ids,
    options.map((option) => ({ id: option.id, answer_text: option.answer_text ?? "" })),
  );
}

/**
 * Insert statement for one selected-option row. The ids columns are only named
 * when migration 0010 has run; the display text is always written.
 */
export function selectionInsert(
  db: D1Database,
  withIds: boolean,
  denominationId: string,
  questionId: string,
  ids: string[],
  options: OptionRef[],
): D1PreparedStatement {
  const text = idsAnswerText(ids, options);
  if (!withIds) {
    return db
      .prepare(
        "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, ?, ?)",
      )
      .bind(denominationId, questionId, text);
  }
  const single = ids.length === 1 ? ids[0] : null;
  const many = ids.length > 1 ? JSON.stringify(ids) : null;
  return db
    .prepare(
      `INSERT INTO denomination_selected_options
         (denomination_id, question_id, answer_text, answer_option_id, answer_option_ids)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(denominationId, questionId, text, single, many);
}
