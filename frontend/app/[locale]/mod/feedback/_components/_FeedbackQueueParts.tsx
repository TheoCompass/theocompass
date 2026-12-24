"use client";
import { AlertTriangle, RotateCcw } from "lucide-react";
import type {
  FeedbackCounts,
  FeedbackFilter,
  FeedbackRow,
  FeedbackStatus,
} from "../../../../../lib/api";
import { Button } from "../../../_components/_Button";
import {
  QUEUE_LIMIT,
  STATUSES,
  contextOf,
  countFor,
  formatWhen,
  matchLabel,
  ratingMetricLabel,
} from "./_feedbackQueueModel";
export function Summary({
  filter,
  counts,
  shown,
}: {
  filter: FeedbackFilter;
  counts: FeedbackCounts;
  shown: number;
}) {
  const total = countFor(filter, counts);
  return (
    <section aria-label="Queue summary" className="card mt-5 p-4 md:p-5">
      <p className="mt-3 text-meta leading-relaxed text-ink-muted">
        Showing <span className="num font-semibold text-ink-soft">{shown}</span>
        {total > shown ? (
          <>
            {" "}
            of <span className="num font-semibold text-ink-soft">{total}</span> — older
            rows are past the {QUEUE_LIMIT}-row limit.
          </>
        ) : (
          " of the queue."
        )}{" "}
        Hiding a row takes it out of the published average, the top-1 figure and the rank
        breakdown; the note itself is never published.
      </p>
    </section>
  );
}
export function ErrorPanel({
  heading,
  message,
  onRetry,
}: {
  heading: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="mt-6 rounded-card border border-punch-500/40 bg-punch-50 p-4 md:p-5">
      <p className="flex items-center gap-2 text-body font-semibold text-punch-ink">
        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        {heading}
      </p>
      <p className="mt-2 text-meta leading-relaxed text-ink-soft">{message}</p>
      <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry} className="mt-3">
        Try again
      </Button>
    </div>
  );
}
export function FeedbackCard({
  row,
  busy,
  saving,
  onStatus,
}: {
  row: FeedbackRow;
  busy: boolean;
  saving: boolean;
  onStatus: (row: FeedbackRow, status: FeedbackStatus) => void;
}) {
  const context = contextOf(row);
  return (
    <article className="card p-4 md:p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-meta text-ink-soft">
          <span className="num text-body font-semibold text-ink">
            {row.rating === null ? "—" : row.rating}
            <span className="text-meta text-ink-muted">/5</span>
          </span>
          <span className="text-meta text-ink-muted">{ratingMetricLabel(row.ratingMetric)}</span>
          <span aria-hidden="true">&middot;</span>
          <span>{matchLabel(row)}</span>
          {row.topMatchName && (
            <>
              <span aria-hidden="true">&middot;</span>
              <span>{row.topMatchName}</span>
            </>
          )}
        </p>
        <p className="meta">{formatWhen(row.createdAt)}</p>
      </header>

      {row.comment ? (
        <blockquote className="mt-3 border-l-2 border-rule pl-3 text-body leading-relaxed whitespace-pre-wrap text-ink">
          {row.comment}
        </blockquote>
      ) : (
        <p className="mt-3 text-meta text-ink-muted">No note &mdash; a rating only.</p>
      )}

      <footer className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-rule pt-3">
        <p className="text-meta text-ink-muted" aria-busy={saving}>
          <span className="num">#{row.id}</span>
          {context ? ` · ${context}` : ""}
          {saving && <span className="ml-1.5">· saving&hellip;</span>}
        </p>

        <div
          role="group"
          aria-label={`Status for feedback ${row.id}`}
          className="flex flex-wrap gap-1.5"
        >
          {STATUSES.map((option) => {
            const active = row.status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onStatus(row, option.value)}
                disabled={active || busy}
                aria-pressed={active}
                className={`meta inline-flex min-h-[44px] items-center rounded-card border px-2 py-1 transition-colors disabled:cursor-default ${
                  active
                    ? "border-cerulean-900 bg-cerulean-900 text-paper"
                    : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </footer>
    </article>
  );
}
