import { CERTAINTY_LABELS, TOLERANCE_LABELS } from "../../shared/rules/index.js";
import type { AdminEnv } from "./admin-editor-io";
import {
  denominationMatchesRow,
  parseMatrixFilter,
  questionMatchesColumn,
} from "./admin-matrix-filter";
import { buildCell, loadMatrixContext, unmatchedWarnings } from "./admin-matrix-store";
import type {
  MatrixCellError,
  MatrixFilter,
  MatrixQuestionRow,
  MatrixWarning,
  OptionRow,
} from "./admin-matrix-types";
import { cellKey, matrixJson, trimmed } from "./admin-matrix-util";
import { selectionInsert } from "./selected-options";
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
    return matrixJson({ ok: false, error: "Body must be a JSON object." }, 400, headers);
  }
  const parsedChanges = readChanges(body);
  if (parsedChanges.changes === null) {
    return matrixJson({ ok: false, error: parsedChanges.error }, 400, headers);
  }
  const changes = parsedChanges.changes;
  let filter: MatrixFilter | null = null;
  if (body.filter !== undefined) {
    if (body.filter === null || typeof body.filter !== "object") {
      return matrixJson({ ok: false, error: "filter must be an object." }, 400, headers);
    }
    const parsed = parseMatrixFilter(body.filter as Record<string, unknown>);
    if (parsed.error !== null) return matrixJson({ ok: false, error: parsed.error }, 400, headers);
    filter = parsed.filter;
  }
  const context = await loadMatrixContext(env);
  const denominationById = new Map(context.denominations.map((row) => [row.id, row]));
  const questionById = new Map(context.questions.map((row) => [row.id, row]));
  const errors: MatrixCellError[] = [];
  const seen = new Set<string>();
  const fail = (change: ChangeInput, rule: string, message: string) => {
    errors.push({
      denomination_id: change.denomination_id,
      question_id: change.question_id,
      rule,
      message,
    });
  };
  const resolved: Array<{ change: ChangeInput; question: MatrixQuestionRow; option: OptionRow; options: OptionRow[] }> = [];
  for (const change of changes) {
    const denomination = denominationById.get(change.denomination_id);
    if (denomination === undefined) {
      fail(change, "matrix_denomination_missing", `denomination ${JSON.stringify(change.denomination_id)} does not exist`);
      continue;
    }
    const question = questionById.get(change.question_id);
    if (question === undefined) {
      fail(change, "matrix_question_missing", `question ${JSON.stringify(change.question_id)} does not exist`);
      continue;
    }
    const options = context.optionsByQuestion.get(question.id) ?? [];
    const option = options.find((candidate) => candidate.id === change.option_id);
    if (option === undefined) {
      fail(change, "matrix_option_mismatch", `option ${JSON.stringify(change.option_id)} is not an option of question ${question.id}`);
      continue;
    }
    resolved.push({ change, question, option, options });
    if (!(CERTAINTY_LABELS as readonly string[]).includes(change.certainty)) {
      fail(change, "matrix_certainty", `certainty ${JSON.stringify(change.certainty)} is not one of ${CERTAINTY_LABELS.join(", ")}`);
    }
    if (!(TOLERANCE_LABELS as readonly string[]).includes(change.tolerance)) {
      fail(change, "matrix_tolerance", `tolerance ${JSON.stringify(change.tolerance)} is not one of ${TOLERANCE_LABELS.join(", ")}`);
    }
    if (filter !== null) {
      const rowVisible = denominationMatchesRow(denomination, filter);
      const columnVisible = questionMatchesColumn(question, filter);
      if (!rowVisible || !columnVisible) {
        fail(change, "matrix_cell_outside_filter", `cell ${change.denomination_id}/${question.id} is outside the submitted filter`);
      }
    }
    const key = cellKey(change.denomination_id, change.question_id);
    if (seen.has(key)) {
      fail(change, "matrix_duplicate_cell", `cell ${change.denomination_id}/${change.question_id} appears more than once`);
    }
    seen.add(key);
  }
  if (errors.length > 0) {
    return matrixJson({ ok: false, errors, warnings: [] }, 422, headers);
  }
  const statements: D1PreparedStatement[] = [];
  for (const { change, question, option, options } of resolved) {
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
  return matrixJson({ ok: true, updated: changes.length, errors: [], warnings }, 200, headers);
}
