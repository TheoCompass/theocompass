import type {
  AnswerOptionView,
  AnswerView,
  DenominationDetail,
  QuestionView,
} from "../_api";
export type Mode = "all" | "quick" | "standard" | "deep";
export const MODES: Array<{ value: Mode; label: string }> = [
  { value: "all", label: "All" },
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
];
export interface DraftFields {
  name: string;
  family: string;
  is_active: boolean;
  founded_year: string;
  region_origin: string;
  description: string;
  est_members_global: string;
}
export const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
export const FIELD_LABEL = "meta block";
export function draftFieldsFrom(detail: DenominationDetail["data"]): DraftFields {
  const denomination = detail.denomination;
  return {
    name: denomination.name,
    family: denomination.family,
    is_active: denomination.is_active,
    founded_year: denomination.founded_year ?? "",
    region_origin: denomination.region_origin ?? "",
    description: denomination.description ?? "",
    est_members_global:
      denomination.est_members_global === null
        ? ""
        : String(denomination.est_members_global),
  };
}
export function answerMapFrom(answers: AnswerView[]): Record<string, AnswerView> {
  const initial: Record<string, AnswerView> = {};
  for (const answer of answers) initial[answer.question_id] = answer;
  return initial;
}
export function snapshotOf(
  fields: DraftFields,
  answers: Record<string, AnswerView>,
): string {
  return JSON.stringify({
    fields,
    answers: Object.keys(answers)
      .sort()
      .map((key) => answers[key]),
  });
}
const ANSWER_COLUMN = /^(.*)_(Answer|Certainty|Tolerance)$/;
export function findingFieldId(column: string): string | null {
  if (column === "Family") return "field-family";
  if (column === "Description") return "field-description";
  const match = ANSWER_COLUMN.exec(column);
  if (match === null) return null;
  const prefix =
    match[2] === "Answer" ? "answer-" : match[2] === "Certainty" ? "certainty-" : "tolerance-";
  return prefix + match[1];
}
export function primaryOption(
  question: QuestionView,
  cell: string,
): AnswerOptionView | undefined {
  const exact = question.options.find((option) => option.answer_text === cell);
  if (exact !== undefined) return exact;
  return [...question.options]
    .sort((left, right) => right.answer_text.length - left.answer_text.length)
    .find(
      (option) =>
        cell === option.answer_text || cell.startsWith(`${option.answer_text}, `),
    );
}
export const SILENCE_APATHETIC = "__silence_apathetic__";
export const SILENCE_HOSTILE = "__silence_hostile__";
export type SilenceKind = "apathetic" | "hostile";
export function silenceKindOf(answer: AnswerView | undefined): SilenceKind | null {
  if (answer === undefined || answer.answer_text.trim() !== "") return null;
  if (answer.certainty === "Not Sure" && answer.tolerance === "Discerning") return "apathetic";
  if (answer.certainty === "Certain" && answer.tolerance === "Opposed") return "hostile";
  return null;
}
export function isRecorded(answer: AnswerView | undefined): boolean {
  return (
    answer !== undefined &&
    (answer.answer_text.trim() !== "" || silenceKindOf(answer) !== null)
  );
}
export function stanceValueOf(answer: AnswerView | undefined): string {
  const cell = answer?.answer_text ?? "";
  if (cell !== "") return cell;
  const kind = silenceKindOf(answer);
  return kind === "apathetic"
    ? SILENCE_APATHETIC
    : kind === "hostile"
      ? SILENCE_HOSTILE
      : "";
}
export function modeQuestionsOf(questions: QuestionView[], mode: Mode): QuestionView[] {
  const orderKey = mode === "all" ? "quick" : mode;
  return [...questions]
    .filter((question) => mode === "all" || question.modes[mode])
    .sort((left, right) => {
      const leftOrder = left.display_order[orderKey] ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.display_order[orderKey] ?? Number.MAX_SAFE_INTEGER;
      return leftOrder - rightOrder || left.id.localeCompare(right.id);
    });
}
export function modeCountsOf(questions: QuestionView[]): Record<Mode, number> {
  const counts: Record<Mode, number> = {
    all: questions.length,
    quick: 0,
    standard: 0,
    deep: 0,
  };
  for (const question of questions) {
    if (question.modes.quick) counts.quick += 1;
    if (question.modes.standard) counts.standard += 1;
    if (question.modes.deep) counts.deep += 1;
  }
  return counts;
}
export function categoriesOf(questions: QuestionView[]): string[] {
  const seen = new Set<string>();
  for (const question of questions) seen.add(question.category_code ?? "GEN");
  return Array.from(seen).sort((left, right) => left.localeCompare(right));
}
export function filterQuestionList(
  modeQuestions: QuestionView[],
  answers: Record<string, AnswerView>,
  category: string,
  onlyUnanswered: boolean,
  search: string,
): QuestionView[] {
  const needle = search.trim().toLowerCase();
  return modeQuestions.filter((question) => {
    if (category !== "all" && (question.category_code ?? "GEN") !== category) return false;
    if (onlyUnanswered && isRecorded(answers[question.id])) return false;
    if (needle === "") return true;
    return (
      question.id.toLowerCase().includes(needle) ||
      question.full_text.toLowerCase().includes(needle)
    );
  });
}
export function groupByCategory(
  questions: QuestionView[],
): Array<{ code: string; questions: QuestionView[] }> {
  const groups = new Map<string, QuestionView[]>();
  for (const question of questions) {
    const code = question.category_code ?? "GEN";
    const existing = groups.get(code);
    if (existing) existing.push(question);
    else groups.set(code, [question]);
  }
  return Array.from(groups, ([code, questions]) => ({ code, questions }));
}
export function savePayloadOf(
  fields: DraftFields,
  answers: Record<string, AnswerView>,
) {
  return {
    name: fields.name,
    family: fields.family,
    is_active: fields.is_active,
    founded_year: fields.founded_year.trim() === "" ? null : fields.founded_year,
    region_origin: fields.region_origin.trim() === "" ? null : fields.region_origin,
    description: fields.description.trim() === "" ? null : fields.description,
    est_members_global:
      fields.est_members_global.trim() === "" ? null : Number(fields.est_members_global),
    answers: Object.values(answers),
  };
}
