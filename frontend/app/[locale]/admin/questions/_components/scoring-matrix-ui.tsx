"use client";
import { Fragment, type ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Button, cx } from "../../../_components/_Button";
import { AXIS_NA_SENTINEL } from "../../../../../../shared/rules/index.js";
import type { RuleFinding } from "../_api";
import {
  EMPTY_DRAFT,
  MATRIX_AXES,
  type AxisDraft,
  type MatrixDrafts,
  type MatrixOption,
  type MatrixRowModel,
} from "./scoring-matrix-model";
export function FindingList({
  findings,
  tone = "error",
}: {
  findings: RuleFinding[];
  tone?: "error" | "warning";
}) {
  if (findings.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1">
      {findings.map((finding, index) => (
        <li
          key={tone + "-" + finding.row + "-" + finding.column + "-" + finding.rule + "-" + index}
          data-severity={tone}
          className={cx(
            "flex items-start gap-2 text-meta leading-snug",
            tone === "error" ? "text-punch-ink" : "text-ink-muted",
          )}
        >
          {tone === "error" ? (
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            <span className="font-medium">{finding.column}:</span> {finding.message}
          </span>
        </li>
      ))}
    </ul>
  );
}
export function MatrixStatus({
  errors,
  warnings,
  error,
  notice,
}: {
  errors: RuleFinding[];
  warnings: RuleFinding[];
  error: string | null;
  notice: string | null;
}) {
  return (
    <>
      {errors.length > 0 ? <FindingList findings={errors} /> : null}
      {warnings.length > 0 ? <FindingList findings={warnings} tone="warning" /> : null}
      {error !== null ? (
        <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
          {error}
        </p>
      ) : null}
      {notice !== null ? <p className="mt-2 text-meta text-ink-muted">{notice}</p> : null}
    </>
  );
}
export function PastePanel({
  id,
  rows,
  placeholder,
  value,
  onChange,
  onApply,
  onClear,
  findings,
  notice,
}: {
  id: string;
  rows: number;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onApply: () => void;
  onClear: () => void;
  findings: RuleFinding[];
  notice: string | null;
}) {
  return (
    <div className="mt-3">
      <label className="meta block" htmlFor={id}>
        Paste matrix
      </label>
      <textarea
        id={id}
        rows={rows}
        className="field mt-1 w-full bg-paper px-3 py-2 text-control text-ink"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onApply}>
          Apply pasted matrix
        </Button>
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear
        </Button>
      </div>
      <FindingList findings={findings} />
      {notice !== null ? (
        <p className="mt-2 text-meta text-ink-muted">{notice}</p>
      ) : null}
    </div>
  );
}
export function MatrixTable({
  axes,
  rows,
  baseline,
  readOnly,
  leadHeader,
  caption,
  onChange,
  expanded,
}: {
  axes: typeof MATRIX_AXES;
  rows: MatrixRowModel[];
  baseline: MatrixDrafts;
  readOnly: boolean;
  leadHeader: string;
  caption: string;
  onChange: (rowKey: string, canonical: string, draft: AxisDraft) => void;
  expanded?: (rowKey: string) => ReactNode;
}) {
  return (
    <div className="card mt-4 max-h-[70vh] overflow-auto p-0">
      <table className="w-full min-w-[76rem] border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-20 bg-paper-raised">
          <tr className="border-b border-rule">
            <th
              scope="col"
              className="meta sticky left-0 z-10 w-56 min-w-[15rem] bg-paper-raised px-3 py-2.5 text-left font-normal"
            >
              {leadHeader}
            </th>
            {axes.map((axis) => (
              <th
                key={axis.key}
                scope="col"
                title={axis.canonical}
                className="meta min-w-[7.5rem] px-2 py-2.5 text-left align-bottom font-normal"
              >
                {axis.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const extra = expanded?.(row.key);
            return (
              <Fragment key={row.key}>
                <tr className="border-b border-rule last:border-b-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 w-56 min-w-[15rem] max-w-[15rem] bg-paper-raised px-3 py-2 text-left align-top font-normal"
                  >
                    {row.lead}
                  </th>
                  {axes.map((axis) => {
                    const draft = row.draft[axis.canonical] ?? EMPTY_DRAFT;
                    const base = baseline[row.key]?.[axis.canonical] ?? EMPTY_DRAFT;
                    const changed =
                      !readOnly &&
                      (draft.na !== base.na || draft.value.trim() !== base.value.trim());
                    return (
                      <td key={axis.key} className="px-2 py-2 align-top">
                        {readOnly ? (
                          <span className="num text-control text-ink">
                            {draft.na
                              ? AXIS_NA_SENTINEL
                              : draft.value.trim() === ""
                                ? "—"
                                : draft.value}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              inputMode="decimal"
                              aria-label={row.label + " " + axis.label}
                              className={cx(
                                "field num w-16 px-2 py-1.5 text-right text-control text-ink disabled:opacity-50",
                                changed ? "bg-cerulean-100/70" : "bg-paper",
                              )}
                              value={draft.value}
                              disabled={draft.na || row.disabled}
                              onChange={(event) =>
                                onChange(row.key, axis.canonical, {
                                  value: event.target.value,
                                  na: draft.na,
                                })
                              }
                            />
                            <label className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center">
                              <input
                                type="checkbox"
                                aria-label={row.label + " " + axis.label + " N/A"}
                                checked={draft.na}
                                disabled={row.disabled}
                                onChange={(event) =>
                                  onChange(row.key, axis.canonical, {
                                    value: draft.value,
                                    na: event.target.checked,
                                  })
                                }
                                className="h-4 w-4 accent-cerulean-900"
                              />
                            </label>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
                {extra !== undefined && extra !== null ? (
                  <tr className="border-b border-rule last:border-b-0">
                    <td colSpan={axes.length + 1} className="px-3 py-3">
                      {extra}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
export function OptionLead({
  option,
  readOnly,
  expanded,
  sourceCount,
  onToggleSources,
}: {
  option: MatrixOption;
  readOnly: boolean;
  expanded: boolean;
  sourceCount: number;
  onToggleSources: () => void;
}) {
  return (
    <>
      <span className="num block text-micro text-ink-soft">
        {option.id === "" ? "New option" : option.id}
      </span>
      <span
        className="mt-0.5 block max-w-[13rem] whitespace-normal break-words text-control text-ink"
        title={option.answer_text}
      >
        {option.answer_text === "" ? "Untitled option" : option.answer_text}
      </span>
      {!readOnly && option.id !== "" ? (
        <span className="mt-1 block">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={"sources-" + option.key}
            onClick={onToggleSources}
          >
            Sources
            {sourceCount > 0 ? (
              <span className="num rounded-full border border-rule px-1.5 text-micro text-ink-soft">
                {sourceCount}
              </span>
            ) : null}
          </Button>
        </span>
      ) : null}
    </>
  );
}
