"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cx } from "../../../_components/_Button";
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
import { MatrixCellView } from "./_DenominationMatrixCell";
import {
  MatrixColumnChooser,
  MatrixFeedback,
  MatrixPager,
  MatrixPastePanel,
  MatrixSaveBar,
  MatrixToolbar,
} from "./_DenominationMatrixPanels";
import {
  EMPTY,
  STICKY_CELL,
  STICKY_HEAD,
  baseMapOf,
  cellMapOf,
  changeSummaryOf,
  changesOf,
  errorKeySet,
  isChanged,
  issueListOf,
  keyOf,
  optionIndex,
  parsePaste,
  sameDraft,
  visibleColumnsOf,
  type Draft,
  type MatrixViewMode,
  type PasteProblem,
} from "./_denominationMatrixModel";
export { matrixSignature } from "./_denominationMatrixModel";
export type { MatrixViewMode } from "./_denominationMatrixModel";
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
  onPendingChange?: (changedCells: number) => void;
}) {
  const readOnly = mode === "view";
  const baseMap = useMemo(() => baseMapOf(cells), [cells]);
  const cellMap = useMemo(() => cellMapOf(cells), [cells]);
  const optionById = useMemo(() => optionIndex(options), [options]);
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [openMode, setOpenMode] = useState<"table" | "stacked">("table");
  const [page, setPage] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteProblems, setPasteProblems] = useState<PasteProblem[]>([]);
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
  const visibleColumns = useMemo(
    () => visibleColumnsOf(columns, activeChoice),
    [columns, activeChoice],
  );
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
  const issueList = useMemo(() => issueListOf(edits, baseMap), [edits, baseMap]);
  const changedCells = useMemo(
    () =>
      Object.keys(edits).filter((key) => !sameDraft(edits[key], baseMap[key] ?? EMPTY)).length,
    [edits, baseMap],
  );
  useEffect(() => {
    onPendingChange?.(changedCells);
  }, [changedCells, onPendingChange]);
  const changes = useMemo<MatrixChange[]>(() => changesOf(edits, baseMap), [edits, baseMap]);
  const summary = changeSummaryOf(changes, changedCells);
  const pageCount = Math.max(1, Math.ceil(rows.length / 50));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(safePage * 50, safePage * 50 + 50);
  const errorKeys = useMemo(() => errorKeySet(errors), [errors]);
  function openCell(denominationId: string, questionId: string, cellMode: "table" | "stacked") {
    if (readOnly) return;
    const key = keyOf(denominationId, questionId);
    snapshot.current = { ...draftFor(denominationId, questionId) };
    setOpenMode(cellMode);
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
  function renderCell(row: MatrixRow, column: MatrixColumn, stacked: boolean) {
    const key = keyOf(row.id, column.id);
    const base = baseMap[key] ?? EMPTY;
    return (
      <MatrixCellView
        row={row}
        column={column}
        cell={cellMap[key]}
        draft={edits[key] ?? base}
        optionById={optionById}
        columnOptions={options[column.id] ?? []}
        failed={errorKeys.has(key)}
        openKey={openKey}
        openMode={openMode}
        readOnly={readOnly}
        stacked={stacked}
        editorRef={editorRef}
        buttonRefs={buttonRefs}
        onOpen={openCell}
        onUpdate={updateDraft}
        onCancel={cancelCell}
        onClose={() => setOpenKey(null)}
        onFocusNext={focusNextCell}
      />
    );
  }
  return (
    <div className="mt-4">
      {!readOnly && (
        <MatrixToolbar
          pasteOpen={pasteOpen}
          summary={summary}
          changedCells={changedCells}
          onTogglePaste={() => setPasteOpen((open) => !open)}
          onDiscard={() => setEdits({})}
        />
      )}

      {!readOnly && pasteOpen && (
        <MatrixPastePanel
          pasteText={pasteText}
          problems={pasteProblems}
          onPasteText={setPasteText}
          onApply={applyPaste}
          onClose={() => {
            setPasteOpen(false);
            setPasteProblems([]);
          }}
        />
      )}

      <div className="card mt-3 max-h-[70vh] overflow-auto p-0">
        <MatrixColumnChooser
          columns={columns}
          visibleColumns={visibleColumns}
          onToggle={toggleColumn}
          onFirstFive={() =>
            setChosenColumns({ key: columnsKey, ids: columns.slice(0, 5).map((column) => column.id) })
          }
          onShowAll={() =>
            setChosenColumns({ key: columnsKey, ids: columns.map((column) => column.id) })
          }
        />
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
                  <div
                    key={column.id}
                    className="rounded-card border border-rule bg-paper-raised p-2"
                  >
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
              Denominations against questions. Rows: {rows.length}. Showing {visibleColumns.length}{" "}
              of {columns.length} columns.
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
                    <span className="mt-0.5 block max-w-[13rem] whitespace-normal break-words text-micro normal-case">
                      {column.full_text}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.id} className="border-b border-rule last:border-b-0">
                  <th scope="row" className={STICKY_CELL}>
                    <span className="num block text-micro text-ink-muted">{row.id}</span>
                    <span className="mt-0.5 block text-micro leading-snug font-semibold text-ink">
                      {row.name}
                    </span>
                    {row.family !== "" && (
                      <span className="mt-0.5 block text-micro text-ink-muted">{row.family}</span>
                    )}
                  </th>
                  {visibleColumns.map((column) => {
                    const key = keyOf(row.id, column.id);
                    const changed = !readOnly && isChanged(key, edits, baseMap);
                    return (
                      <td
                        key={column.id}
                        className={cx("px-2 py-2 align-top", changed && "bg-cerulean-100/70")}
                      >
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

      <MatrixPager
        page={safePage}
        pageCount={pageCount}
        total={rows.length}
        onPage={setPage}
      />

      <MatrixFeedback errors={errors} issues={issueList} warnings={warnings} />

      {!readOnly && (
        <MatrixSaveBar
          saving={saving}
          stale={stale}
          canSave={changes.length > 0 && issueList.length === 0}
          onSave={() => onSave(changes)}
        />
      )}

      {filter.denomination !== "" && (
        <p className="mt-3 text-meta text-ink-muted">
          Row filter is pinned to {filter.denomination}; widen the filter to edit other denominations.
        </p>
      )}
    </div>
  );
}
