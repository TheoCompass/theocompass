"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ClipboardPaste } from "lucide-react";
import { Button, cx } from "../../../_components/_Button";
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
  MatrixFilter,
  MatrixOption,
  MatrixRow,
  MatrixWarning,
} from "../_api";

/**
 * The denomination matrix: rows are denominations, columns are questions, and
 * one cell is (answer option, certainty, tolerance).
 *
 * This component never fetches and never writes. The page owns the filter, the
 * load and the save; here a cell edit becomes a draft, a draft becomes a diff,
 * and the diff is what the Save button sends. The same component is meant to be
 * mounted read-only on the public data page, so everything that writes is
 * behind `mode === "edit"`.
 *
 * Scroll: the table lives in one overflow container with CSS sticky row and
 * column headers. The browser holds 169 rows without virtualisation, but the
 * rows are paged in groups of 50 because 169 sticky cells make the first paint
 * and the row-height recalculation on every keystroke noticeably slow.
 *
 * Keyboard: click or Enter opens a cell into three native selects (an answer,
 * a certainty, a tolerance). Escape reverts the cell to the value it had when
 * it was opened. Tab out of the last select commits and moves to the next cell
 * in the row. Blur commits too: clicking Save blurs the open cell, so treating
 * blur as discard would throw the edit away at the moment the author saves it.
 */

export type MatrixViewMode = "edit" | "view";

interface Draft {
  option_id: string;
  certainty: string;
  tolerance: string;
}

const EMPTY: Draft = { option_id: "", certainty: "", tolerance: "" };
const FIELD = "field w-full bg-paper px-2 py-1 text-micro text-ink";
const STICKY_HEAD = "meta sticky left-0 z-10 w-56 min-w-[14rem] bg-paper-raised px-3 py-2.5 text-left font-normal";
const STICKY_CELL = "sticky left-0 z-10 w-56 min-w-[14rem] max-w-[15rem] bg-paper-raised px-3 py-2 text-left align-top font-normal";

function keyOf(denominationId: string, questionId: string): string {
  return denominationId + "|" + questionId;
}

function draftOf(cell: MatrixCell | undefined): Draft {
  if (cell === undefined) return EMPTY;
  return {
    option_id: cell.option_id ?? "",
    certainty: cell.certainty ?? "",
    tolerance: cell.tolerance ?? "",
  };
}

function sameDraft(left: Draft, right: Draft): boolean {
  return (
    left.option_id === right.option_id &&
    left.certainty === right.certainty &&
    left.tolerance === right.tolerance
  );
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Split one line, honouring RFC 4180 double quotes (answer text contains commas). */
function splitFields(line: string, delimiter: string): string[] {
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

interface PasteProblem {
  line: number;
  message: string;
}

/**
 * Parse the long-form master TSV (Denomination_ID, Question_ID, Answer,
 * Certainty, Tolerance), matching the answer text with the shared matcher.
 *
 * Every rejection is reported with its physical line number and the paste is
 * applied only when there are none: a half-applied paste is worse than a
 * refused one.
 */
function parsePaste(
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
      const segments = splitMultiSelect(answer, questionOptions.map((candidate) => candidate.answer_text));
      const detail = segments === null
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
        message: certainty === "" ? "Certainty is empty." : "Unknown certainty " + JSON.stringify(certainty) + ".",
      });
      continue;
    }
    if (!TOLERANCE_LABELS.includes(tolerance)) {
      problems.push({
        line: lineNumber,
        message: tolerance === "" ? "Tolerance is empty." : "Unknown tolerance " + JSON.stringify(tolerance) + ".",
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

/**
 * Identity of the loaded matrix content: row ids, column ids and every cell's
 * value. The page uses it as the component `key`, so fresh server data resets
 * local drafts by remounting instead of an effect clearing state after render.
 */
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
        [cell.denomination_id, cell.question_id, cell.option_id ?? "", cell.certainty ?? "", cell.tolerance ?? ""].join("~"),
      )
      .join(",")
  );
}

export function DenominationMatrix({
  mode,
  rows,
  columns,
  cells,
  options,
  filter,
  saving,
  stale = false,
  errors,
  warnings,
  onSave,
  onPendingChange,
}: {
  mode: MatrixViewMode;
  rows: MatrixRow[];
  columns: MatrixColumn[];
  cells: MatrixCell[];
  options: Record<string, MatrixOption[]>;
  filter: MatrixFilter;
  saving: boolean;
  stale?: boolean;
  errors: MatrixCellError[];
  warnings: MatrixWarning[];
  onSave: (changes: MatrixChange[]) => void;
  /** Reports how many cells differ from the loaded data, so the page can guard leaving. */
  onPendingChange?: (changedCells: number) => void;
}) {
  const readOnly = mode === "view";
  const baseMap = useMemo(() => {
    const map: Record<string, Draft> = {};
    for (const cell of cells) {
      map[keyOf(cell.denomination_id, cell.question_id)] = draftOf(cell);
    }
    return map;
  }, [cells]);
  const cellMap = useMemo(() => {
    const map: Record<string, MatrixCell> = {};
    for (const cell of cells) {
      map[keyOf(cell.denomination_id, cell.question_id)] = cell;
    }
    return map;
  }, [cells]);
  const optionById = useMemo(() => {
    const map: Record<string, MatrixOption> = {};
    for (const questionOptions of Object.values(options)) {
      for (const option of questionOptions) {
        map[option.id] = option;
      }
    }
    return map;
  }, [options]);

  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Both views mount the same cells (one is hidden by CSS); only the view the
  // moderator clicked may hold the editor, so focus cannot land in a hidden one.
  const [openMode, setOpenMode] = useState<"table" | "stacked">("table");
  const [page, setPage] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteProblems, setPasteProblems] = useState<PasteProblem[]>([]);
  // The choice is tagged with the column-list identity it was made for, so a
  // different filter result starts from the first five without a reset effect.
  const [chosenColumns, setChosenColumns] = useState<{ key: string; ids: string[] } | null>(null);
  const snapshot = useRef<Draft | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (openKey === null) return;
    const target = editorRef.current?.querySelector<HTMLSelectElement>("select");
    target?.focus();
  }, [openKey]);

  const columnsKey = columns.map((column) => column.id).join(",");
  const activeChoice = chosenColumns && chosenColumns.key === columnsKey ? chosenColumns.ids : null;

  const visibleColumns = useMemo(() => {
    if (activeChoice === null) return columns.slice(0, 5);
    const chosen = new Set(activeChoice);
    return columns.filter((column) => chosen.has(column.id));
  }, [columns, activeChoice]);

  function toggleColumn(id: string) {
    const current = activeChoice ?? columns.slice(0, 5).map((column) => column.id);
    if (current.includes(id)) {
      if (current.length <= 1) return;
      setChosenColumns({ key: columnsKey, ids: current.filter((value) => value !== id) });
    } else {
      setChosenColumns({ key: columnsKey, ids: [...current, id] });
    }
  }

  const draftFor = useCallback(
    (denominationId: string, questionId: string): Draft => {
      const key = keyOf(denominationId, questionId);
      return edits[key] ?? baseMap[key] ?? EMPTY;
    },
    [edits, baseMap],
  );

  const issueList = useMemo(() => {
    const issues: string[] = [];
    for (const [key, draft] of Object.entries(edits)) {
      const base = baseMap[key] ?? EMPTY;
      if (sameDraft(draft, base)) continue;
      const label = key.split("|").join(" / ");
      if (draft.option_id === "") {
        issues.push(label + ": choose an answer option before saving.");
      } else {
        if (!CERTAINTY_LABELS.includes(draft.certainty)) {
          issues.push(label + ": certainty must be one of " + CERTAINTY_LABELS.join(", ") + ".");
        }
        if (!TOLERANCE_LABELS.includes(draft.tolerance)) {
          issues.push(label + ": tolerance must be one of " + TOLERANCE_LABELS.join(", ") + ".");
        }
      }
    }
    return issues;
  }, [edits, baseMap]);

  const changedCells = useMemo(
    () =>
      Object.keys(edits).filter((key) => !sameDraft(edits[key], baseMap[key] ?? EMPTY)).length,
    [edits, baseMap],
  );

  useEffect(() => {
    onPendingChange?.(changedCells);
  }, [changedCells, onPendingChange]);

  const changes = useMemo<MatrixChange[]>(() => {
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
  }, [edits, baseMap]);

  const changedDenominations = useMemo(
    () => new Set(changes.map((change) => change.denomination_id)).size,
    [changes],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / 50));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(safePage * 50, safePage * 50 + 50);
  const errorKeys = useMemo(() => {
    const set = new Set<string>();
    for (const error of errors) set.add(keyOf(error.denomination_id, error.question_id));
    return set;
  }, [errors]);

  function openCell(denominationId: string, questionId: string, mode: "table" | "stacked" = "table") {
    if (readOnly) return;
    const key = keyOf(denominationId, questionId);
    snapshot.current = { ...draftFor(denominationId, questionId) };
    setOpenMode(mode);
    setOpenKey(key);
  }

  function updateDraft(patch: Partial<Draft>) {
    if (openKey === null) return;
    setEdits((previous) => {
      const base = baseMap[openKey] ?? EMPTY;
      const current = previous[openKey] ?? base;
      return { ...previous, [openKey]: { ...current, ...patch } };
    });
  }

  function cancelCell() {
    if (openKey === null) return;
    const base = baseMap[openKey] ?? EMPTY;
    const restore = snapshot.current ?? base;
    setEdits((previous) => {
      const next = { ...previous };
      if (sameDraft(restore, base)) delete next[openKey];
      else next[openKey] = { ...restore };
      return next;
    });
    setOpenKey(null);
  }

  function focusNextCell(denominationId: string, questionId: string) {
    const rowIndex = visibleRows.findIndex((row) => row.id === denominationId);
    const columnIndex = visibleColumns.findIndex((column) => column.id === questionId);
    if (rowIndex < 0 || columnIndex < 0) return;
    let nextRow = rowIndex;
    let nextColumn = columnIndex + 1;
    if (nextColumn >= visibleColumns.length) {
      nextColumn = 0;
      nextRow += 1;
    }
    const row = visibleRows[nextRow];
    if (row === undefined) {
      setOpenKey(null);
      return;
    }
    const nextKey = keyOf(row.id, visibleColumns[nextColumn].id);
    setOpenKey(null);
    buttonRefs.current.get(nextKey)?.focus();
  }

  function applyPaste() {
    const result = parsePaste(pasteText, rows, columns, options);
    setPasteProblems(result.problems);
    if (result.problems.length > 0) return;
    setEdits((previous) => ({ ...previous, ...result.edits }));
    setPasteOpen(false);
    setPasteText("");
  }

  if (rows.length === 0 || columns.length === 0) {
    return (
      <div className="card mt-4 p-5">
        <p className="text-meta leading-relaxed text-ink-muted">
          No denomination and question both match this filter. Widen the row filter or the column mode.
        </p>
      </div>
    );
  }


  /**
   * One editable answer cell. Kept in one place so the desktop table and the
   * stacked phone cards open, edit and revert exactly the same draft.
   */
  function renderCell(row: MatrixRow, column: MatrixColumn, stacked: boolean) {
    const key = keyOf(row.id, column.id);
    const cell = cellMap[key];
    const base = baseMap[key] ?? EMPTY;
    const draft = edits[key] ?? base;
    const option = draft.option_id === "" ? undefined : optionById[draft.option_id];
    const staleText = option === undefined && cell !== undefined && !cell.matched ? cell.answer_text : "";
    const failed = errorKeys.has(key);
    const isOpen = openKey === key && openMode === (stacked ? "stacked" : "table");
    const label = option?.answer_text ?? (staleText !== "" ? staleText : "");
    return (
      <div>
        {isOpen ? (
          <div
            ref={editorRef}
            className="min-w-[12rem] space-y-1.5"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                cancelCell();
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setOpenKey(null);
              }
            }}
          >
            <select
              aria-label={"Answer for " + row.id + " " + column.id}
              className={FIELD}
              value={draft.option_id}
              onChange={(event) => updateDraft({ option_id: event.target.value })}
            >
              <option value="">Pick an answer</option>
              {(options[column.id] ?? []).map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.answer_text}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1">
              <select
                aria-label={"Certainty for " + row.id + " " + column.id}
                className={FIELD}
                value={draft.certainty}
                onChange={(event) => updateDraft({ certainty: event.target.value })}
              >
                <option value="">Certainty</option>
                {CERTAINTY_LABELS.map((label) => (
                  <option key={label} value={label}>{label}</option>
                ))}
              </select>
              <select
                aria-label={"Tolerance for " + row.id + " " + column.id}
                className={FIELD}
                value={draft.tolerance}
                onChange={(event) => updateDraft({ tolerance: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Tab" && !event.shiftKey) {
                    event.preventDefault();
                    focusNextCell(row.id, column.id);
                  }
                }}
              >
                <option value="">Tolerance</option>
                {TOLERANCE_LABELS.map((label) => (
                  <option key={label} value={label}>{label}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-micro text-ink-muted">Esc reverts this cell</span>
              <button
                type="button"
                className="inline-flex min-h-[44px] items-center text-micro text-ink-muted underline hover:text-ink"
                onClick={cancelCell}
              >
                Revert
              </button>
            </div>
          </div>
        ) : readOnly ? (
          <div className={stacked ? "w-full" : "max-w-[13rem]"}>
            <span
              className={cx("block text-micro leading-snug", staleText !== "" ? "text-punch-ink" : label === "" ? "text-ink-muted" : "text-ink")}
              title={label}
            >
              {label === "" ? "—" : label}
            </span>
            {staleText !== "" && (
              <span className="mt-0.5 block text-micro font-medium text-punch-ink">unmatched</span>
            )}
          </div>
        ) : (
          <button
            ref={(node) => {
              if (node === null) buttonRefs.current.delete(key);
              else buttonRefs.current.set(key, node);
            }}
            type="button"
            onClick={() => openCell(row.id, column.id, stacked ? "stacked" : "table")}
            className={cx(
              `block w-full rounded-card px-1.5 py-1 text-left text-micro leading-snug transition-colors hover:bg-muted-soft ${stacked ? "min-h-[44px]" : "max-w-[13rem]"}`,
              failed && "border border-punch-ink",
            )}
            title={label !== "" ? label : "No answer"}
          >
            <span className={cx("block whitespace-normal break-words", staleText !== "" ? "text-punch-ink" : label === "" ? "text-ink-muted" : "text-ink")}>
              {label === "" ? "—" : label}
            </span>
            {staleText !== "" ? (
              <span className="mt-0.5 block font-medium text-punch-ink">unmatched</span>
            ) : (
              (draft.certainty !== "" || draft.tolerance !== "") && (
                <span className="mt-0.5 flex flex-wrap gap-1">
                  {draft.certainty !== "" && <span className="meta">{draft.certainty}</span>}
                  {draft.tolerance !== "" && <span className="meta">{draft.tolerance}</span>}
                </span>
              )
            )}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-4">
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={pasteOpen}
            onClick={() => setPasteOpen((open) => !open)}
          >
            <ClipboardPaste aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            Paste
          </Button>
          <p className="meta" aria-live="polite">
            {changedCells === 0
              ? "No changes"
              : changedCells + (changedCells === 1 ? " cell changed" : " cells changed") + " across " + changedDenominations + (changedDenominations === 1 ? " denomination" : " denominations")}
          </p>
          {changedCells > 0 && (
            <button
              type="button"
              className="inline-flex min-h-[44px] items-center text-micro text-ink-muted underline hover:text-ink"
              onClick={() => setEdits({})}
            >
              Discard changes
            </button>
          )}
        </div>
      )}

      {!readOnly && pasteOpen && (
        <div className="card mt-3 p-4">
          <label className="meta block" htmlFor="matrix-paste">
            Paste rows
          </label>
          <p className="mt-1 text-meta leading-snug text-ink-muted">
            One row per cell, with a header: Denomination_ID, Question_ID, Answer, Certainty, Tolerance.
            A question outside the current column filter is reported, not dropped.
          </p>
          <textarea
            id="matrix-paste"
            className="field num mt-2 min-h-32 w-full bg-paper px-3 py-2 text-micro text-ink"
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
            placeholder={"Denomination_ID\tQuestion_ID\tAnswer\tCertainty\tTolerance"}
            spellCheck={false}
          />
          {pasteProblems.length > 0 && (
            <ul className="mt-2 space-y-1" role="alert">
              {pasteProblems.slice(0, 8).map((problem) => (
                <li key={problem.line + "-" + problem.message} className="flex items-start gap-2 text-meta leading-snug text-punch-ink">
                  <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>
                    <span className="num font-medium">line {problem.line}:</span> {problem.message}
                  </span>
                </li>
              ))}
              {pasteProblems.length > 8 && (
                <li className="text-meta text-ink-muted">and {pasteProblems.length - 8} more</li>
              )}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={applyPaste} disabled={pasteText.trim() === ""}>
              Fill cells
            </Button>
            <Button variant="ghost" size="sm" onClick={() => { setPasteOpen(false); setPasteProblems([]); }}>
              Close
            </Button>
          </div>
        </div>
      )}

      <div className="card mt-3 max-h-[70vh] overflow-auto p-0">
        <div className="border-b border-rule p-3">
          <details>
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-control font-medium text-ink">
              <span>Columns · showing {visibleColumns.length} of {columns.length}</span>
              <span className="meta">Choose</span>
            </summary>
            <p className="meta mt-2 leading-snug">
              Pick the questions to show as columns. Rows and saved answers stay the same; opening a cell edits the same record either way.
            </p>
            <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {columns.map((column) => (
                <label key={column.id} className="flex min-h-[44px] cursor-pointer items-start gap-2 rounded-card px-2 py-2 hover:bg-muted-soft">
                  <input
                    type="checkbox"
                    checked={visibleColumns.some((visible) => visible.id === column.id)}
                    onChange={() => toggleColumn(column.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-cerulean-900"
                  />
                  <span className="min-w-0 text-meta leading-snug text-ink">
                    <span className="num block text-ink-muted">{column.id}</span>
                    <span className="block break-words">{column.full_text}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setChosenColumns({ key: columnsKey, ids: columns.slice(0, 5).map((column) => column.id) })}>
                First 5
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setChosenColumns({ key: columnsKey, ids: columns.map((column) => column.id) })}>
                Show all {columns.length}
              </Button>
            </div>
          </details>
        </div>
        <div className="divide-y divide-rule lg:hidden">
          {visibleRows.map((row) => (
            <section key={row.id} className="p-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="num text-micro text-ink-muted">{row.id}</span>
                <h3 className="text-control font-semibold text-ink">{row.name}</h3>
                {row.family !== "" && <span className="meta">{row.family}</span>}
              </div>
              <div className="mt-2 space-y-2">
                {visibleColumns.map((column) => (
                  <div key={column.id} className="rounded-card border border-rule bg-paper-raised p-2">
                    <p className="text-meta leading-snug text-ink-muted">
                      <span className="num">{column.id}</span> · {column.full_text}
                    </p>
                    <div className="mt-1.5">{renderCell(row, column, true)}</div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="hidden lg:block">
        <table className="w-full min-w-[60rem] border-collapse text-left">
          <caption className="sr-only">
            Denominations against questions. Rows: {rows.length}. Showing {visibleColumns.length} of {columns.length} columns.
          </caption>
          <thead className="sticky top-0 z-20 bg-paper-raised">
            <tr className="border-b border-rule">
              <th scope="col" className={STICKY_HEAD}>
                Denomination
              </th>
              {visibleColumns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  title={column.full_text}
                  className="meta min-w-[13rem] px-2 py-2.5 text-left align-bottom font-normal"
                >
                  <span className="num block text-micro text-ink-muted">{column.id}</span>
                  <span className="mt-0.5 block max-w-[13rem] whitespace-normal break-words text-micro normal-case">{column.full_text}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-b border-rule last:border-b-0">
                <th scope="row" className={STICKY_CELL}>
                  <span className="num block text-micro text-ink-muted">{row.id}</span>
                  <span className="mt-0.5 block text-micro leading-snug font-semibold text-ink">{row.name}</span>
                  {row.family !== "" && (
                    <span className="mt-0.5 block text-micro text-ink-muted">{row.family}</span>
                  )}
                </th>
                {visibleColumns.map((column) => {
                  const key = keyOf(row.id, column.id);
                  const changed = !readOnly && !sameDraft(edits[key] ?? baseMap[key] ?? EMPTY, baseMap[key] ?? EMPTY);
                  return (
                    <td key={column.id} className={cx("px-2 py-2 align-top", changed && "bg-cerulean-100/70")}>
                      {renderCell(row, column, false)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {rows.length > 50 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="meta">
            {safePage * 50 + 1}–{Math.min(rows.length, safePage * 50 + 50)} of {rows.length} denominations
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
              Previous 50
            </Button>
            <Button variant="secondary" size="sm" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
              Next 50
            </Button>
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <ul className="mt-3 space-y-1" role="alert">
          {errors.slice(0, 6).map((error, index) => (
            <li key={error.denomination_id + "-" + error.question_id + "-" + index} className="flex items-start gap-2 text-meta leading-snug text-punch-ink">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                <span className="font-medium">{error.denomination_id} / {error.question_id}:</span> {error.message}
              </span>
            </li>
          ))}
          {errors.length > 6 && <li className="text-meta text-ink-muted">and {errors.length - 6} more</li>}
        </ul>
      )}

      {issueList.length > 0 && (
        <ul className="mt-3 space-y-1" role="alert">
          {issueList.slice(0, 6).map((issue) => (
            <li key={issue} className="text-meta leading-snug text-punch-ink">{issue}</li>
          ))}
          {issueList.length > 6 && <li className="text-meta text-ink-muted">and {issueList.length - 6} more</li>}
        </ul>
      )}

      {warnings.length > 0 && (
        <details className="mt-3">
          <summary className="meta cursor-pointer text-ink-muted">
            {warnings.length} unmatched {warnings.length === 1 ? "cell" : "cells"} this save did not touch
          </summary>
          <ul className="mt-2 space-y-1">
            {warnings.slice(0, 10).map((warning, index) => (
              <li key={warning.denomination_id + "-" + warning.question_id + "-" + index} className="text-meta leading-snug text-ink-muted">
                {warning.denomination_id} / {warning.question_id}: {JSON.stringify(warning.answer_text)} is not one of its current options
              </li>
            ))}
            {warnings.length > 10 && <li className="text-meta text-ink-muted">and {warnings.length - 10} more</li>}
          </ul>
        </details>
      )}

      {!readOnly && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={saving || stale || changes.length === 0 || issueList.length > 0}
            onClick={() => onSave(changes)}
          >
            {saving ? "Saving" : "Save changes"}
          </Button>
          <p className="text-meta text-ink-muted">
            One PATCH for every changed cell. The answer text is derived from the option on the server.
          </p>
        </div>
      )}

      {filter.denomination !== "" && (
        <p className="mt-3 text-meta text-ink-muted">
          Row filter is pinned to {filter.denomination}; widen the filter to edit other denominations.
        </p>
      )}
    </div>
  );
}
