"use client";
import type { RefObject } from "react";
import { cx } from "../../../_components/_Button";
import { CERTAINTY_LABELS, TOLERANCE_LABELS } from "../../../../../../shared/rules/index.js";
import type { MatrixCell, MatrixColumn, MatrixOption, MatrixRow } from "../_api";
import { FIELD, keyOf, type Draft } from "./_denominationMatrixModel";
export function MatrixCellView({
  row,
  column,
  cell,
  draft,
  optionById,
  columnOptions,
  failed,
  openKey,
  openMode,
  readOnly,
  stacked,
  editorRef,
  buttonRefs,
  onOpen,
  onUpdate,
  onCancel,
  onClose,
  onFocusNext,
}: {
  row: MatrixRow;
  column: MatrixColumn;
  cell: MatrixCell | undefined;
  draft: Draft;
  optionById: Record<string, MatrixOption>;
  columnOptions: MatrixOption[];
  failed: boolean;
  openKey: string | null;
  openMode: "table" | "stacked";
  readOnly: boolean;
  stacked: boolean;
  editorRef: RefObject<HTMLDivElement | null>;
  buttonRefs: RefObject<Map<string, HTMLButtonElement>>;
  onOpen: (denominationId: string, questionId: string, mode: "table" | "stacked") => void;
  onUpdate: (patch: Partial<Draft>) => void;
  onCancel: () => void;
  onClose: () => void;
  onFocusNext: (denominationId: string, questionId: string) => void;
}) {
  const key = keyOf(row.id, column.id);
  const option = draft.option_id === "" ? undefined : optionById[draft.option_id];
  const staleText =
    option === undefined && cell !== undefined && !cell.matched ? cell.answer_text : "";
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
              onCancel();
            }
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              onClose();
            }
          }}
        >
          <select
            aria-label={"Answer for " + row.id + " " + column.id}
            className={FIELD}
            value={draft.option_id}
            onChange={(event) => onUpdate({ option_id: event.target.value })}
          >
            <option value="">Pick an answer</option>
            {columnOptions.map((candidate) => (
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
              onChange={(event) => onUpdate({ certainty: event.target.value })}
            >
              <option value="">Certainty</option>
              {CERTAINTY_LABELS.map((labelText) => (
                <option key={labelText} value={labelText}>
                  {labelText}
                </option>
              ))}
            </select>
            <select
              aria-label={"Tolerance for " + row.id + " " + column.id}
              className={FIELD}
              value={draft.tolerance}
              onChange={(event) => onUpdate({ tolerance: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Tab" && !event.shiftKey) {
                  event.preventDefault();
                  onFocusNext(row.id, column.id);
                }
              }}
            >
              <option value="">Tolerance</option>
              {TOLERANCE_LABELS.map((labelText) => (
                <option key={labelText} value={labelText}>
                  {labelText}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-micro text-ink-muted">Esc reverts this cell</span>
            <button
              type="button"
              className="inline-flex min-h-[44px] items-center text-micro text-ink-muted underline hover:text-ink"
              onClick={onCancel}
            >
              Revert
            </button>
          </div>
        </div>
      ) : readOnly ? (
        <div className={stacked ? "w-full" : "max-w-[13rem]"}>
          <span
            className={cx(
              "block text-micro leading-snug",
              staleText !== ""
                ? "text-punch-ink"
                : label === ""
                  ? "text-ink-muted"
                  : "text-ink",
            )}
            title={label}
          >
            {label === "" ? "—" : label}
          </span>
          {staleText !== "" && (
            <span className="mt-0.5 block text-micro font-medium text-punch-ink">
              unmatched
            </span>
          )}
        </div>
      ) : (
        <button
          ref={(node) => {
            if (node === null) buttonRefs.current.delete(key);
            else buttonRefs.current.set(key, node);
          }}
          type="button"
          onClick={() => onOpen(row.id, column.id, stacked ? "stacked" : "table")}
          className={cx(
            `block w-full rounded-card px-1.5 py-1 text-left text-micro leading-snug transition-colors hover:bg-muted-soft ${stacked ? "min-h-[44px]" : "max-w-[13rem]"}`,
            failed && "border border-punch-ink",
          )}
          title={label !== "" ? label : "No answer"}
        >
          <span
            className={cx(
              "block whitespace-normal break-words",
              staleText !== ""
                ? "text-punch-ink"
                : label === ""
                  ? "text-ink-muted"
                  : "text-ink",
            )}
          >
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
