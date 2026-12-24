import {
  CERTAINTY_LABELS,
  TOLERANCE_LABELS,
  splitMultiSelect,
} from "../../../../../../shared/rules/index.js";
import type {
  MatrixCell,
  MatrixCellError,
  MatrixChange,
  MatrixColumn,
  MatrixOption,
  MatrixRow,
} from "../_api";
export type MatrixViewMode = "edit" | "view";
export interface Draft {
  option_id: string;
  certainty: string;
  tolerance: string;
}
export const EMPTY: Draft = { option_id: "", certainty: "", tolerance: "" };
export const FIELD = "field w-full bg-paper px-2 py-1 text-micro text-ink";
export const STICKY_HEAD =
  "meta sticky left-0 z-10 w-56 min-w-[14rem] bg-paper-raised px-3 py-2.5 text-left font-normal";
export const STICKY_CELL =
  "sticky left-0 z-10 w-56 min-w-[14rem] max-w-[15rem] bg-paper-raised px-3 py-2 text-left align-top font-normal";
export function keyOf(denominationId: string, questionId: string): string {
  return denominationId + "|" + questionId;
}
export function draftOf(cell: MatrixCell | undefined): Draft {
  if (cell === undefined) return EMPTY;
  return {
    option_id: cell.option_id ?? "",
    certainty: cell.certainty ?? "",
    tolerance: cell.tolerance ?? "",
  };
}
export function sameDraft(left: Draft, right: Draft): boolean {
  return (
    left.option_id === right.option_id &&
    left.certainty === right.certainty &&
    left.tolerance === right.tolerance
  );
}
export function isChanged(
  key: string,
  edits: Record<string, Draft>,
  baseMap: Record<string, Draft>,
): boolean {
  const base = baseMap[key] ?? EMPTY;
  return !sameDraft(edits[key] ?? base, base);
}
export function baseMapOf(cells: MatrixCell[]): Record<string, Draft> {
  const map: Record<string, Draft> = {};
  for (const cell of cells) {
    map[keyOf(cell.denomination_id, cell.question_id)] = draftOf(cell);
  }
  return map;
}
export function cellMapOf(cells: MatrixCell[]): Record<string, MatrixCell> {
  const map: Record<string, MatrixCell> = {};
  for (const cell of cells) {
    map[keyOf(cell.denomination_id, cell.question_id)] = cell;
  }
  return map;
}
export function optionIndex(options: Record<string, MatrixOption[]>): Record<string, MatrixOption> {
  const map: Record<string, MatrixOption> = {};
  for (const questionOptions of Object.values(options)) {
    for (const option of questionOptions) map[option.id] = option;
  }
  return map;
}
export function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}
export function splitFields(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += character;
      }
    } else if (character === '"' && current === "") {
      quoted = true;
    } else if (character === delimiter) {
      fields.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  fields.push(current);
  return fields;
}
export interface PasteProblem {
  line: number;
  message: string;
}
export function parsePaste(
  text: string,
  rows: MatrixRow[],
  columns: MatrixColumn[],
  options: Record<string, MatrixOption[]>,
): { edits: Record<string, Draft>; problems: PasteProblem[] } {
  const edits: Record<string, Draft> = {};
  const problems: PasteProblem[] = [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) {
    problems.push({ line: 1, message: "Paste a header row and at least one data row." });
    return { edits, problems };
  }
  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const header = splitFields(lines[0], delimiter).map(normalizeHeader);
  const find = (names: string[]): number => {
    for (const name of names) {
      const index = header.indexOf(name);
      if (index >= 0) return index;
    }
    return -1;
  };
  const denominationIndex = find(["denominationid", "denomination"]);
  const questionIndex = find(["questionid", "question"]);
  const answerIndex = find(["answer"]);
  const certaintyIndex = find(["certainty"]);
  const toleranceIndex = find(["tolerance"]);
  const missing: string[] = [];
  if (denominationIndex < 0) missing.push("Denomination_ID");
  if (questionIndex < 0) missing.push("Question_ID");
  if (answerIndex < 0) missing.push("Answer");
  if (certaintyIndex < 0) missing.push("Certainty");
  if (toleranceIndex < 0) missing.push("Tolerance");
  if (missing.length > 0) {
    problems.push({ line: 1, message: "Header is missing " + missing.join(", ") + "." });
    return { edits, problems };
  }
  const rowIds = new Set(rows.map((row) => row.id));
  const columnIds = new Set(columns.map((column) => column.id));
  for (let index = 1; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const fields = splitFields(lines[index], delimiter);
    const denominationId = (fields[denominationIndex] ?? "").trim();
    const questionId = (fields[questionIndex] ?? "").trim();
    const answer = (fields[answerIndex] ?? "").trim();
    const certainty = (fields[certaintyIndex] ?? "").trim();
    const tolerance = (fields[toleranceIndex] ?? "").trim();
    if (!rowIds.has(denominationId)) {
      problems.push({
        line: lineNumber,
        message: denominationId + " is not in the current denomination filter.",
      });
      continue;
    }
    if (!columnIds.has(questionId)) {
      problems.push({
        line: lineNumber,
        message: questionId + " is not in the current question filter.",
      });
      continue;
    }
    const questionOptions = options[questionId] ?? [];
    const option = questionOptions.find((candidate) => candidate.answer_text === answer);
    if (option === undefined) {
      const segments = splitMultiSelect(
        answer,
        questionOptions.map((candidate) => candidate.answer_text),
      );
      const detail =
        segments === null
          ? "matches none of the question's options"
          : "selects " + segments.length + " options and a matrix cell holds one";
      problems.push({
        line: lineNumber,
        message: questionId + ": answer " + JSON.stringify(answer) + " " + detail + ".",
      });
      continue;
    }
    if (!CERTAINTY_LABELS.includes(certainty)) {
      problems.push({
        line: lineNumber,
        message:
          certainty === ""
            ? "Certainty is empty."
            : "Unknown certainty " + JSON.stringify(certainty) + ".",
      });
      continue;
    }
    if (!TOLERANCE_LABELS.includes(tolerance)) {
      problems.push({
        line: lineNumber,
        message:
          tolerance === ""
            ? "Tolerance is empty."
            : "Unknown tolerance " + JSON.stringify(tolerance) + ".",
      });
      continue;
    }
    edits[keyOf(denominationId, questionId)] = {
      option_id: option.id,
      certainty,
      tolerance,
    };
  }
  return { edits, problems };
}
export function matrixSignature(
  rows: MatrixRow[],
  columns: MatrixColumn[],
  cells: MatrixCell[],
): string {
  return (
    rows.map((row) => row.id).join(",") +
    "//" +
    columns.map((column) => column.id).join(",") +
    "//" +
    cells
      .map((cell) =>
        [
          cell.denomination_id,
          cell.question_id,
          cell.option_id ?? "",
          cell.certainty ?? "",
          cell.tolerance ?? "",
        ].join("~"),
      )
      .join(",")
  );
}
export function issueListOf(
  edits: Record<string, Draft>,
  baseMap: Record<string, Draft>,
): string[] {
  const issues: string[] = [];
  for (const [key, draft] of Object.entries(edits)) {
    const base = baseMap[key] ?? EMPTY;
    if (sameDraft(draft, base)) continue;
    const label = key.split("|").join(" / ");
    if (draft.option_id === "") {
      issues.push(label + ": choose an answer option before saving.");
    } else {
      if (!CERTAINTY_LABELS.includes(draft.certainty)) {
        issues.push(
          label + ": certainty must be one of " + CERTAINTY_LABELS.join(", ") + ".",
        );
      }
      if (!TOLERANCE_LABELS.includes(draft.tolerance)) {
        issues.push(
          label + ": tolerance must be one of " + TOLERANCE_LABELS.join(", ") + ".",
        );
      }
    }
  }
  return issues;
}
export function changesOf(
  edits: Record<string, Draft>,
  baseMap: Record<string, Draft>,
): MatrixChange[] {
  const list: MatrixChange[] = [];
  for (const [key, draft] of Object.entries(edits)) {
    const base = baseMap[key] ?? EMPTY;
    if (sameDraft(draft, base) || draft.option_id === "") continue;
    const parts = key.split("|");
    list.push({
      denomination_id: parts[0],
      question_id: parts[1],
      option_id: draft.option_id,
      certainty: draft.certainty,
      tolerance: draft.tolerance,
    });
  }
  list.sort((left, right) =>
    left.denomination_id === right.denomination_id
      ? left.question_id.localeCompare(right.question_id)
      : left.denomination_id.localeCompare(right.denomination_id),
  );
  return list;
}
export function errorKeySet(errors: MatrixCellError[]): Set<string> {
  const set = new Set<string>();
  for (const error of errors) set.add(keyOf(error.denomination_id, error.question_id));
  return set;
}
export function visibleColumnsOf(
  columns: MatrixColumn[],
  activeChoice: string[] | null,
): MatrixColumn[] {
  if (activeChoice === null) return columns.slice(0, 5);
  const chosen = new Set(activeChoice);
  return columns.filter((column) => chosen.has(column.id));
}
export function changeSummaryOf(changes: MatrixChange[], changedCells: number): string {
  if (changedCells === 0) return "No changes";
  const denominations = new Set(changes.map((change) => change.denomination_id)).size;
  return (
    changedCells +
    (changedCells === 1 ? " cell changed" : " cells changed") +
    " across " +
    denominations +
    (denominations === 1 ? " denomination" : " denominations")
  );
}
