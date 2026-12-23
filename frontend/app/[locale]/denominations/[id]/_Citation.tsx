import { BookOpen } from "lucide-react";
import type { PublicSource } from "../_api";

/** Only http(s) links become anchors; anything else is printed, so a stray scheme cannot navigate. */
export function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

/**
 * Inferred bases carry no written source: the citation text is the explanation
 * of why the stance was inferred, so it is printed in full with an "Inferred"
 * chip instead of a link. Written sources are also printed in full — nothing
 * is clipped behind an ellipsis when the citation is shown or expanded.
 */
export function SourceAnchor({ source, label }: { source: PublicSource; label?: string }) {
  if (source.is_inferred === true || !isHttpUrl(source.url)) {
    return (
      <span
        aria-label={label ? `${label}: ${source.citation_text}` : undefined}
        className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-meta text-ink-muted"
      >
        <span className="min-w-0 break-words">{source.citation_text}</span>
        {source.is_inferred === true && (
          <span
            className="meta shrink-0 rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft"
            title="Inferred — no direct written source; the text explains why this stance was inferred"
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
      aria-label={label ? `${label}: ${source.citation_text}` : undefined}
      className="break-words text-meta text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
    >
      {source.citation_text}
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
  const allInferred = sources.every((source) => source.is_inferred === true);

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
        {sources.map((source, index) => (
          <li key={`${source.citation_text}-${index}`} className="min-w-0 break-words">
            <SourceAnchor source={source} />
            {source.description ? (
              <p className="mt-0.5 max-w-prose text-meta leading-snug text-ink-soft">
                {source.description}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
