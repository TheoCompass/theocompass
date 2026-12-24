import { AXIS_KEYS, scoringVector } from "../../shared/rules/index.js";
import { hasSelectionIds, idsAnswerText, loadSelections, rowOptionIds, type SelectionRow } from "./selected-options";
import type {
  AnswerRecord,
  DenominationError,
  DenominationRow,
  OptionRow,
  QuestionRow,
  ReferenceData,
  StoredAnswer,
  ValidationContext,
  ValidationSummary,
} from "./admin-denominations-types";
async function hasUpdatedAtColumn(db: D1Database): Promise<boolean> {
  try {
    const info = await db.prepare("PRAGMA table_info(denominations)").all<{ name: string }>();
    return (info.results ?? []).some((column) => column.name === "updated_at");
  } catch {
    return false;
  }
}
export async function loadReference(db: D1Database, withScoring: boolean): Promise<ReferenceData> {
  const statements = [
    db.prepare(
      `SELECT id, category_code, full_text, include_quick, include_standard, include_deep,
              display_order_quick, display_order_standard, display_order_deep
         FROM questions
        ORDER BY id`,
    ),
    db.prepare(
      "SELECT id, question_id, answer_text, theological_label, description FROM answer_options ORDER BY question_id, id",
    ),
    db.prepare("SELECT family_name FROM denomination_families ORDER BY family_name"),
    db.prepare(
      `SELECT
         SUM(CASE WHEN include_quick = 1 THEN 1 ELSE 0 END) AS quick_total,
         SUM(CASE WHEN include_standard = 1 THEN 1 ELSE 0 END) AS standard_total,
         SUM(CASE WHEN include_deep = 1 THEN 1 ELSE 0 END) AS deep_total
       FROM questions`,
    ),
  ];
  if (withScoring) {
    statements.push(db.prepare(`SELECT answer_id, ${AXIS_KEYS.join(", ")} FROM answer_scoring`));
  }
  const [questionResult, optionResult, familyResult, countResult, scoringResult] = await db.batch(statements);
  const questions = (questionResult.results ?? []) as unknown as QuestionRow[];
  const options = (optionResult.results ?? []) as unknown as OptionRow[];
  const optionsByQuestion = new Map<string, OptionRow[]>();
  const answerTextsByQuestion = new Map<string, string[]>();
  for (const option of options) {
    const list = optionsByQuestion.get(option.question_id) ?? [];
    list.push(option);
    optionsByQuestion.set(option.question_id, list);
    if (option.answer_text !== null) {
      const texts = answerTextsByQuestion.get(option.question_id) ?? [];
      texts.push(option.answer_text);
      answerTextsByQuestion.set(option.question_id, texts);
    }
  }
  const families = new Set(
    ((familyResult.results ?? []) as unknown as { family_name: string }[]).map((row) => row.family_name),
  );
  const counts = (countResult.results?.[0] ?? {}) as Record<string, number | null>;
  let scoring: Map<string, Record<string, number | null>> | null = null;
  if (scoringResult) {
    scoring = new Map();
    for (const row of (scoringResult.results ?? []) as unknown as Record<string, unknown>[]) {
      scoring.set(String(row.answer_id), scoringVector(row));
    }
  }
  return {
    questions,
    optionsByQuestion,
    answerTextsByQuestion,
    families,
    scoring,
    quickTotal: Number(counts.quick_total ?? 0),
    standardTotal: Number(counts.standard_total ?? 0),
    deepTotal: Number(counts.deep_total ?? 0),
    hasUpdatedAt: await hasUpdatedAtColumn(db),
    hasSelectionIds: await hasSelectionIds(db),
  };
}
export function validationContext(reference: ReferenceData): ValidationContext {
  return {
    questions: reference.questions.map((question) => ({ id: question.id })),
    optionsByQuestion: reference.answerTextsByQuestion,
    families: reference.families,
  };
}
export function summarize(result: { errors: DenominationError[] }): ValidationSummary {
  return {
    ok: result.errors.length === 0,
    error_count: result.errors.length,
    first_error: result.errors[0]?.message ?? null,
  };
}
export async function loadAnswerRecords(
  db: D1Database,
  reference: ReferenceData,
  denominationId?: string,
): Promise<Map<string, Map<string, AnswerRecord>>> {
  const answerSql =
    "SELECT denomination_id, question_id, certainty, tolerance FROM denomination_answers" +
    (denominationId === undefined ? "" : " WHERE denomination_id = ?");
  const answerStatement =
    denominationId === undefined ? db.prepare(answerSql) : db.prepare(answerSql).bind(denominationId);
  const [answerResult, selections] = await Promise.all([
    answerStatement.all<StoredAnswer>(),
    loadSelections(db, reference.hasSelectionIds, denominationId),
  ]);
  const byDenomination = new Map<string, Map<string, AnswerRecord>>();
  const recordFor = (denomination: string, questionId: string): AnswerRecord => {
    let answers = byDenomination.get(denomination);
    if (answers === undefined) {
      answers = new Map();
      byDenomination.set(denomination, answers);
    }
    let record = answers.get(questionId);
    if (record === undefined) {
      record = {
        question_id: questionId,
        parts: [],
        answer_text: "",
        certainty: "",
        tolerance: "",
        option_ids: [],
      };
      answers.set(questionId, record);
    }
    return record;
  };
  for (const selection of selections as SelectionRow[]) {
    const record = recordFor(selection.denomination_id, selection.question_id);
    const text = (selection.answer_text ?? "").trim();
    if (text !== "") record.parts.push(text);
    const options = reference.optionsByQuestion.get(selection.question_id) ?? [];
    for (const optionId of rowOptionIds(selection, options)) {
      if (!record.option_ids.includes(optionId)) record.option_ids.push(optionId);
    }
  }
  for (const answer of (answerResult.results ?? []) as unknown as StoredAnswer[]) {
    const record = recordFor(answer.denomination_id, answer.question_id);
    record.certainty = answer.certainty ?? "";
    record.tolerance = answer.tolerance ?? "";
  }
  for (const answers of byDenomination.values()) {
    for (const record of answers.values()) {
      const options = reference.optionsByQuestion.get(record.question_id) ?? [];
      const display = record.option_ids.length > 0 ? idsAnswerText(record.option_ids, options) : "";
      record.answer_text = display === "" ? record.parts.join(", ") : display;
    }
  }
  return byDenomination;
}
export function answersForValidation(answers: Map<string, AnswerRecord> | undefined) {
  if (answers === undefined) return [];
  return [...answers.values()].map((record) => ({
    question_id: record.question_id,
    answer_text: record.answer_text,
    certainty: record.certainty,
    tolerance: record.tolerance,
    option_ids: record.option_ids,
  }));
}
export function denominationSelect(hasUpdatedAt: boolean): string {
  const extra = hasUpdatedAt ? ", updated_at" : "";
  return `SELECT id, name, family, founded_year, region_origin, description, is_active, est_members_global${extra}
            FROM denominations`;
}
export async function loadDenomination(
  db: D1Database,
  id: string,
  hasUpdatedAt: boolean,
): Promise<DenominationRow | null> {
  return db
    .prepare(`${denominationSelect(hasUpdatedAt)} WHERE id = ?`)
    .bind(id)
    .first<DenominationRow>()
    .then((row) => row ?? null);
}
