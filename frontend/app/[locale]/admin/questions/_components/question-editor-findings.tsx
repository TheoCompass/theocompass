"use client";
import { AlertTriangle, Info } from "lucide-react";
import type { RuleFinding } from "../_api";
function FindingRow({
  finding,
  severity,
  onSelect,
}: {
  finding: RuleFinding;
  severity: "error" | "warning";
  onSelect: (finding: RuleFinding) => void;
}) {
  return (
    <li
      data-severity={severity}
      className={
        "flex items-start gap-2 text-meta leading-snug " +
        (severity === "error" ? "text-punch-ink" : "text-ink-muted")
      }
    >
      {severity === "error" ? (
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      ) : (
        <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      )}
      <button
        type="button"
        onClick={() => onSelect(finding)}
        className="inline-flex min-h-[44px] items-start py-1 text-left underline-offset-2 hover:underline focus-visible:underline"
      >
        <span className="font-medium">{finding.column}:</span> {finding.message}
      </button>
    </li>
  );
}
export function QuestionSaveSummary({
  optionCount,
  errors,
  warnings,
  savedAt,
  onSelect,
}: {
  optionCount: number;
  errors: RuleFinding[];
  warnings: RuleFinding[];
  savedAt: string | null;
  onSelect: (finding: RuleFinding) => void;
}) {
  const panelOk = errors.length === 0;
  return (
    <div
      className={"card sticky top-24 z-20 mt-6 p-3 " + (panelOk ? "" : "border-punch-ink")}
      aria-live="polite"
    >
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-ink-soft">
        <span className="num text-control font-semibold text-ink">{optionCount}</span>
        <span>{optionCount === 1 ? "option" : "options"}</span>
        <span aria-hidden="true">&middot;</span>
        {panelOk ? (
          <span className="text-ink-muted">ok</span>
        ) : (
          <span className="num font-semibold text-punch-ink">
            {errors.length} {errors.length === 1 ? "error" : "errors"}
          </span>
        )}
        <span aria-hidden="true">&middot;</span>
        <span className="num">{warnings.length}</span>
        <span>{warnings.length === 1 ? "warning" : "warnings"}</span>
        {savedAt !== null && (
          <>
            <span aria-hidden="true">&middot;</span>
            <span className="text-ink-muted">
              saved {new Date(savedAt).toLocaleTimeString()}
            </span>
          </>
        )}
      </p>

      {errors.length > 0 && (
        <ul className="mt-2 space-y-1" data-testid="admin-question-errors">
          {errors.slice(0, 3).map((finding, index) => (
            <FindingRow
              key={"error-" + finding.column + "-" + finding.rule + "-" + String(index)}
              finding={finding}
              severity="error"
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}

      {errors.length > 3 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-meta text-ink-soft underline-offset-2 hover:underline">
            Show all {errors.length} errors
          </summary>
          <ul className="mt-2 space-y-1" data-testid="admin-question-errors-more">
            {errors.slice(3).map((finding, index) => (
              <FindingRow
                key={"error-more-" + finding.column + "-" + finding.rule + "-" + String(index)}
                finding={finding}
                severity="error"
                onSelect={onSelect}
              />
            ))}
          </ul>
        </details>
      )}

      {warnings.length > 0 && (
        <ul className="mt-2 space-y-1">
          {warnings.map((finding, index) => (
            <FindingRow
              key={"warning-" + finding.column + "-" + finding.rule + "-" + String(index)}
              finding={finding}
              severity="warning"
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
