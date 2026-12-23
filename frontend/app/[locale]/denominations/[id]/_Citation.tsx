import { BookOpen } from "lucide-react";
import { isInferredSource, sourceDisplay } from "../../../../lib/source-display";
import type { PublicSource } from "../_api";

/** Only http(s) links become anchors; anything else is printed, so a stray scheme cannot navigate. */
export function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

/**
 * Inferred bases carry no written source: the rationale is printed in full with
 * one "Inferred" chip instead of a link (the reviewed description when there is
 * one, otherwise the legacy citation_text — see sourceDisplay). Written sources
 * are also printed in full — nothing is clipped behind an ellipsis when the
 * citation is shown or expanded.
 */
export function SourceAnchor({ source, label }: { source: PublicSource; label?: string }) {
  const { primary, inferred } = sourceDisplay(source);
  if (inferred || !isHttpUrl(source.url)) {
    return (
      <span
        aria-label={label ? `${label}: ${primary}` : undefined}
        className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-meta text-ink-muted"
      >
        <span className="min-w-0 break-words">{primary}</span>
        {inferred && (
          <span
            className="meta shrink-0 rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft"
            title="Inferred — no direct written source; the text is the rationale for the inferred stance"
          >
            Inferred
          </span>
        )}
      </span>
    );
  }
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label ? `${label}: ${primary}` : undefined}
      className="break-words text-meta text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
    >
      {primary}
    </a>
  );
}

/**
 * The citation for one datum.
 *
 * A datum with no source shows nothing at all — no dash, no "not cited". Every
 * citation — one source or several — folds behind a short summary and expands
 * in place, because printed source text or a long list on every row would bury
 * the answers. An inferred-only citation keeps its "Inferred" chip visible in
 * the summary so the source type is clear before expanding.
 */
export function Citation({
  sources,
  label,
}: {
  sources: PublicSource[] | undefined;
  /** What this citation is for, e.g. "Citation for answer". */
  label: string;
}) {
  if (!sources || sources.length === 0) return null;

  const countLabel = `${sources.length} ${sources.length === 1 ? "source" : "sources"}`;
  const allInferred = sources.every((source) => isInferredSource(source));

  return (
    <details className="min-w-0">
      <summary
        aria-label={`${label}: ${countLabel}${allInferred ? " (inferred)" : ""}`}
        className="flex w-fit cursor-pointer list-none items-center gap-1 text-meta text-ink-muted marker:content-none hover:text-ink [&::-webkit-details-marker]:hidden"
      >
        <BookOpen aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        {countLabel}
        {allInferred && (
          <span
            className="meta shrink-0 rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft"
            title="Inferred — no direct written source; the text explains why this stance was inferred"
          >
            Inferred
          </span>
        )}
      </summary>
      <ul className="mt-1 space-y-1 border-l border-rule pl-3">
        {sources.map((source, index) => {
          const { secondary } = sourceDisplay(source);
          return (
            <li key={`${source.citation_text}-${index}`} className="min-w-0 break-words">
              <SourceAnchor source={source} />
              {secondary !== null ? (
                <p className="mt-0.5 max-w-prose text-meta leading-snug text-ink-soft">{secondary}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
