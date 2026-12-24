"use client";
import { AlertTriangle, Search } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { QUIZ_CATEGORY_SHORT_LABELS } from "../../../christian-denominations/_constants";
import type { DenominationError, ValidationSummary } from "../_api";
import { FIELD_INPUT, FIELD_LABEL, MODES, type Mode } from "./_denominationEditorModel";
function FindingList({
  findings,
  more,
  onFocus,
}: {
  findings: DenominationError[];
  more: boolean;
  onFocus: (finding: DenominationError) => void;
}) {
  return (
    <ul
      className="mt-2 space-y-1"
      data-testid={more ? "admin-denomination-errors-more" : "admin-denomination-errors"}
    >
      {findings.map((finding, index) => (
        <li
          key={`${finding.column}-${finding.rule}-${index}${more ? "-more" : ""}`}
          className="flex items-start gap-2 text-meta leading-snug text-punch-ink"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            strokeWidth={1.75}
          />
          <button
            type="button"
            onClick={() => onFocus(finding)}
            className="inline-flex min-h-[44px] items-start py-1 text-left underline-offset-2 hover:underline focus-visible:underline"
          >
            <span className="font-medium">{finding.column}:</span> {finding.message}
          </button>
        </li>
      ))}
    </ul>
  );
}
export function DenominationAnswersControls({
  mode,
  onModeChange,
  modeCounts,
  search,
  onSearchChange,
  category,
  onCategoryChange,
  categories,
  onlyUnanswered,
  onOnlyUnansweredChange,
  answeredCount,
  silenceCount,
  shownCount,
  modeCount,
  savedAt,
  serverValidation,
  saving,
  panelOk,
  errors,
  onFocusFinding,
}: {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  modeCounts: Record<Mode, number>;
  search: string;
  onSearchChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  categories: string[];
  onlyUnanswered: boolean;
  onOnlyUnansweredChange: (value: boolean) => void;
  answeredCount: number;
  silenceCount: number;
  shownCount: number;
  modeCount: number;
  savedAt: string | null;
  serverValidation: ValidationSummary | null;
  saving: boolean;
  panelOk: boolean;
  errors: DenominationError[];
  onFocusFinding: (finding: DenominationError) => void;
}) {
  function toggleGroups(open: boolean) {
    document
      .querySelectorAll<HTMLDetailsElement>("details[data-question-group]")
      .forEach((node) => {
        node.open = open;
      });
  }
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="answers-heading" className="text-control font-semibold text-ink">
          Answers
        </h2>
        <div role="group" aria-label="Question mode" className="flex flex-wrap gap-1.5">
          {MODES.map((option) => {
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onModeChange(option.value)}
                className={[
                  "meta inline-flex min-h-[44px] items-center gap-1 rounded-card border px-2.5 py-1 transition-colors",
                  active
                    ? "border-cerulean-900 bg-cerulean-900 text-paper"
                    : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink",
                ].join(" ")}
              >
                {option.label}
                <span className="num">{modeCounts[option.value]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[12rem] flex-1">
          <span className={FIELD_LABEL}>Find a question</span>
          <span className="relative mt-1.5 block">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Question text or id"
              className={`${FIELD_INPUT} pl-8`}
            />
          </span>
        </label>

        <label className="min-w-[10rem]">
          <span className={FIELD_LABEL}>Topic</span>
          <select
            value={category}
            onChange={(event) => onCategoryChange(event.target.value)}
            className={`${FIELD_INPUT} mt-1.5`}
          >
            <option value="all">All topics</option>
            {categories.map((code) => (
              <option key={code} value={code}>
                {QUIZ_CATEGORY_SHORT_LABELS[code] ?? code}
              </option>
            ))}
          </select>
        </label>

        <label className="flex min-h-[44px] items-center gap-2 pb-2 text-control text-ink-soft">
          <input
            type="checkbox"
            checked={onlyUnanswered}
            onChange={(event) => onOnlyUnansweredChange(event.target.checked)}
            className="h-4 w-4 accent-cerulean-900"
          />
          Unanswered only
        </label>
      </div>

      <div
        className={`card sticky top-24 z-20 mt-4 p-3 ${panelOk ? "" : "border-punch-ink"}`}
        aria-live="polite"
      >
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-ink-soft">
          <span className="num text-control font-semibold text-ink">{answeredCount}</span>
          <span>answered</span>
          <span aria-hidden="true">&middot;</span>
          <span className="num">{shownCount}</span>
          <span>shown</span>
          <span aria-hidden="true">&middot;</span>
          <span>
            <span className="num text-control font-semibold text-ink">{silenceCount}</span>{" "}
            silent
          </span>
          <span aria-hidden="true">&middot;</span>
          {panelOk ? (
            <span className="text-ink-muted">ok</span>
          ) : (
            <span className="num font-semibold text-punch-ink">
              {errors.length} {errors.length === 1 ? "error" : "errors"}
            </span>
          )}
          {savedAt !== null && (
            <>
              <span aria-hidden="true">&middot;</span>
              <span className="text-ink-muted">
                saved {new Date(savedAt).toLocaleTimeString()}
              </span>
            </>
          )}
          {serverValidation !== null && (
            <>
              <span aria-hidden="true">&middot;</span>
              <span className="text-ink-muted">checked by the server</span>
            </>
          )}
        </p>
        <div className="mt-2 flex items-center gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={saving || !panelOk}
            data-testid="admin-save-denomination-status"
          >
            {saving ? "Saving" : "Save record"}
          </Button>
        </div>
        {errors.length > 0 && (
          <FindingList findings={errors.slice(0, 3)} more={false} onFocus={onFocusFinding} />
        )}
        {errors.length > 3 && (
          <details className="mt-2">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-meta text-ink-soft underline-offset-2 hover:underline">
              Show all {errors.length} errors
            </summary>
            <FindingList findings={errors.slice(3)} more onFocus={onFocusFinding} />
          </details>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="meta text-ink-muted">
          Grouped by topic. {shownCount} of {modeCount} shown.
        </p>
        <span className="flex items-center gap-2">
          <button
            type="button"
            className="meta inline-flex min-h-[44px] items-center rounded-card border border-rule px-2.5 py-1 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
            onClick={() => toggleGroups(true)}
          >
            Expand all
          </button>
          <button
            type="button"
            className="meta inline-flex min-h-[44px] items-center rounded-card border border-rule px-2.5 py-1 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
            onClick={() => toggleGroups(false)}
          >
            Collapse all
          </button>
        </span>
      </div>
    </>
  );
}
