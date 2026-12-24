"use client";
import { AlertTriangle, ClipboardPaste } from "lucide-react";
import { Button } from "../../../_components/_Button";
import type { MatrixCellError, MatrixColumn, MatrixWarning } from "../_api";
import type { PasteProblem } from "./_denominationMatrixModel";
export const PASTE_PLACEHOLDER =
  "Denomination_ID\tQuestion_ID\tAnswer\tCertainty\tTolerance";
export function MatrixToolbar({
  pasteOpen,
  summary,
  changedCells,
  onTogglePaste,
  onDiscard,
}: {
  pasteOpen: boolean;
  summary: string;
  changedCells: number;
  onTogglePaste: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        aria-expanded={pasteOpen}
        onClick={onTogglePaste}
      >
        <ClipboardPaste aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
        Paste
      </Button>
      <p className="meta" aria-live="polite">
        {summary}
      </p>
      {changedCells > 0 && (
        <button
          type="button"
          className="inline-flex min-h-[44px] items-center text-micro text-ink-muted underline hover:text-ink"
          onClick={onDiscard}
        >
          Discard changes
        </button>
      )}
    </div>
  );
}
export function MatrixPastePanel({
  pasteText,
  problems,
  onPasteText,
  onApply,
  onClose,
}: {
  pasteText: string;
  problems: PasteProblem[];
  onPasteText: (value: string) => void;
  onApply: () => void;
  onClose: () => void;
}) {
  return (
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
        onChange={(event) => onPasteText(event.target.value)}
        placeholder={PASTE_PLACEHOLDER}
        spellCheck={false}
      />
      {problems.length > 0 && (
        <ul className="mt-2 space-y-1" role="alert">
          {problems.slice(0, 8).map((problem) => (
            <li
              key={problem.line + "-" + problem.message}
              className="flex items-start gap-2 text-meta leading-snug text-punch-ink"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
              />
              <span>
                <span className="num font-medium">line {problem.line}:</span> {problem.message}
              </span>
            </li>
          ))}
          {problems.length > 8 && (
            <li className="text-meta text-ink-muted">and {problems.length - 8} more</li>
          )}
        </ul>
      )}
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={onApply} disabled={pasteText.trim() === ""}>
          Fill cells
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
export function MatrixColumnChooser({
  columns,
  visibleColumns,
  onToggle,
  onFirstFive,
  onShowAll,
}: {
  columns: MatrixColumn[];
  visibleColumns: MatrixColumn[];
  onToggle: (id: string) => void;
  onFirstFive: () => void;
  onShowAll: () => void;
}) {
  return (
    <div className="border-b border-rule p-3">
      <details>
        <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-control font-medium text-ink">
          <span>
            Columns · showing {visibleColumns.length} of {columns.length}
          </span>
          <span className="meta">Choose</span>
        </summary>
        <p className="meta mt-2 leading-snug">
          Pick the questions to show as columns. Rows and saved answers stay the same; opening a
          cell edits the same record either way.
        </p>
        <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          {columns.map((column) => (
            <label
              key={column.id}
              className="flex min-h-[44px] cursor-pointer items-start gap-2 rounded-card px-2 py-2 hover:bg-muted-soft"
            >
              <input
                type="checkbox"
                checked={visibleColumns.some((visible) => visible.id === column.id)}
                onChange={() => onToggle(column.id)}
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
          <Button variant="secondary" size="sm" onClick={onFirstFive}>
            First 5
          </Button>
          <Button variant="secondary" size="sm" onClick={onShowAll}>
            Show all {columns.length}
          </Button>
        </div>
      </details>
    </div>
  );
}
export function MatrixFeedback({
  errors,
  issues,
  warnings,
}: {
  errors: MatrixCellError[];
  issues: string[];
  warnings: MatrixWarning[];
}) {
  return (
    <>
      {errors.length > 0 && (
        <ul className="mt-3 space-y-1" role="alert">
          {errors.slice(0, 6).map((error, index) => (
            <li
              key={error.denomination_id + "-" + error.question_id + "-" + index}
              className="flex items-start gap-2 text-meta leading-snug text-punch-ink"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
              />
              <span>
                <span className="font-medium">
                  {error.denomination_id} / {error.question_id}:
                </span>{" "}
                {error.message}
              </span>
            </li>
          ))}
          {errors.length > 6 && (
            <li className="text-meta text-ink-muted">and {errors.length - 6} more</li>
          )}
        </ul>
      )}

      {issues.length > 0 && (
        <ul className="mt-3 space-y-1" role="alert">
          {issues.slice(0, 6).map((issue) => (
            <li key={issue} className="text-meta leading-snug text-punch-ink">
              {issue}
            </li>
          ))}
          {issues.length > 6 && (
            <li className="text-meta text-ink-muted">and {issues.length - 6} more</li>
          )}
        </ul>
      )}

      {warnings.length > 0 && (
        <details className="mt-3">
          <summary className="meta cursor-pointer text-ink-muted">
            {warnings.length} unmatched {warnings.length === 1 ? "cell" : "cells"} this save did not
            touch
          </summary>
          <ul className="mt-2 space-y-1">
            {warnings.slice(0, 10).map((warning, index) => (
              <li
                key={warning.denomination_id + "-" + warning.question_id + "-" + index}
                className="text-meta leading-snug text-ink-muted"
              >
                {warning.denomination_id} / {warning.question_id}:{" "}
                {JSON.stringify(warning.answer_text)} is not one of its current options
              </li>
            ))}
            {warnings.length > 10 && (
              <li className="text-meta text-ink-muted">and {warnings.length - 10} more</li>
            )}
          </ul>
        </details>
      )}
    </>
  );
}
export function MatrixPager({
  page,
  pageCount,
  total,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (total <= 50) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p className="meta">
        {page * 50 + 1}–{Math.min(total, page * 50 + 50)} of {total} denominations
      </p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
        >
          Previous 50
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= pageCount - 1}
          onClick={() => onPage(page + 1)}
        >
          Next 50
        </Button>
      </div>
    </div>
  );
}
export function MatrixSaveBar({
  saving,
  stale,
  canSave,
  onSave,
}: {
  saving: boolean;
  stale: boolean;
  canSave: boolean;
  onSave: () => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button size="sm" disabled={saving || stale || !canSave} onClick={onSave}>
        {saving ? "Saving" : "Save changes"}
      </Button>
      <p className="text-meta text-ink-muted">
        One PATCH for every changed cell. The answer text is derived from the option on the server.
      </p>
    </div>
  );
}
