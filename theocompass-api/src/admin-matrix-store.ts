import type { AdminEnv } from "./admin-editor-io";
import { cellKey, trimmed } from "./admin-matrix-util";
import {
  hasSelectionIds,
  idsAnswerText,
  loadSelections,
  rowOptionIds,
  type SelectionRow,
} from "./selected-options";
import type {
  AnswerRow,
  DenominationRow,
  MatrixCell,
  MatrixContext,
  MatrixQuestionRow,
  MatrixWarning,
  OptionRow,
} from "./admin-matrix-types";
export async function loadMatrixContext(env: AdminEnv): Promise<MatrixContext> {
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
export function buildCell(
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
export function distinctSorted(values: string[]): string[] {
  return [...new Set(values.filter((value) => value !== ""))].sort((left, right) =>
    left.localeCompare(right),
  );
}
export function unmatchedWarnings(cells: MatrixCell[]): MatrixWarning[] {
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
