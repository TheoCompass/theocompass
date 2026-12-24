import type { QuestionSummary } from "../_api";
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
export function validationCell(row: QuestionSummary) {
  if (!row.validation.ok) {
    return (
      <span className="block max-w-[20rem]" data-testid={"admin-question-validation-" + row.id}>
        <span className="num text-meta font-semibold text-punch-ink">
          {countLabel(row.validation.error_count, "error", "errors")}
        </span>
        {row.validation.first_error !== null && (
          <span
            className="mt-1 block whitespace-normal break-words text-meta leading-snug text-ink-muted"
            data-testid={"admin-question-first-error-" + row.id}
          >
            {row.validation.first_error}
          </span>
        )}
      </span>
    );
  }
  if (row.validation.warning_count > 0) {
    return (
      <span className="block max-w-[20rem]" data-testid={"admin-question-validation-" + row.id}>
        <span className="text-meta text-ink-muted">
          {countLabel(row.validation.warning_count, "warning", "warnings")}
        </span>
        {row.validation.first_warning !== null && (
          <span className="mt-1 block whitespace-normal break-words text-meta leading-snug text-ink-muted">
            {row.validation.first_warning}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="text-meta text-ink-muted" data-testid={"admin-question-validation-" + row.id}>
      ok
    </span>
  );
}
const MODE_FLAGS = [
  { key: "quick", letter: "Q" },
  { key: "standard", letter: "S" },
  { key: "deep", letter: "D" },
] as const;
export function modeCell(row: QuestionSummary) {
  return (
    <span className="num text-meta">
      {MODE_FLAGS.map((flag, index) => {
        const on = row.modes[flag.key];
        return (
          <span key={flag.key}>
            {index > 0 && <span className="text-ink-muted"> </span>}
            <span
              className={on ? "text-ink-soft" : "text-ink-muted"}
              title={`${flag.key} ${on ? "included" : "excluded"}`}
            >
              {on ? flag.letter : "\u2013"}
            </span>
          </span>
        );
      })}
    </span>
  );
}
