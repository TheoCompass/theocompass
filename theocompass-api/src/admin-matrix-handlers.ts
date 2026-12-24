import { isActive } from "../../shared/rules/index.js";
import type { AdminEnv } from "./admin-editor-io";
import {
  denominationMatchesRow,
  parseMatrixFilter,
  questionMatchesColumn,
  sortedColumns,
} from "./admin-matrix-filter";
import { buildCell, distinctSorted, loadMatrixContext, unmatchedWarnings } from "./admin-matrix-store";
import type { MatrixCell } from "./admin-matrix-types";
import { matrixJson, trimmed } from "./admin-matrix-util";
export async function handleGetDenominationMatrix(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const { filter, error } = parseMatrixFilter(url.searchParams);
  if (error !== null) return matrixJson({ ok: false, error }, 400, headers);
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
  return matrixJson(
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
