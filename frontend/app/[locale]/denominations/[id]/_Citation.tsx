import { BookOpen } from "lucide-react";
import type { PublicSource } from "../_api";

function shorten(text: string, max = 60): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Only http(s) links become anchors; anything else is printed, so a stray scheme cannot navigate. */
export function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

/**
 * Inferred bases carry no written source: the citation text states the basis,
 * so it is printed with an "Inferred" chip instead of a link.
 */
export function SourceAnchor({ source, label }: { source: PublicSource; label?: string }) {
  const text = shorten(source.citation_text, 44);
  if (source.is_inferred === true || !isHttpUrl(source.url)) {
    return (
      <span
        title={source.citation_text}
        aria-label={label ? `${label}: ${source.citation_text}` : undefined}
        className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-meta text-ink-muted"
      >
        <span>{text}</span>
        {source.is_inferred === true && (
          <span
            className="meta rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft"
            title="Inferred basis — no written source; the basis is in the cited text"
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
      title={source.citation_text}
      aria-label={label ? `${label}: ${source.citation_text}` : undefined}
      className="text-meta text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
    >
      {text}
    </a>
  );
}

/**
 * The citation for one datum.
 *
 * A datum with no source shows nothing at all — no dash, no "not cited". A datum
 * with one source shows a book icon and the citation; several sources fold into
 * a summary that expands in place, because a long list on every row would bury
 * the answers.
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

  if (sources.length === 1) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1">
        <BookOpen aria-hidden className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />
        <SourceAnchor source={sources[0]} label={label} />
      </span>
    );
  }

  return (
    <details className="min-w-0">
      <summary
        aria-label={`${label}: ${sources.length} sources`}
        className="flex w-fit cursor-pointer items-center gap-1 text-meta text-ink-muted marker:content-none hover:text-ink"
      >
        <BookOpen aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        {sources.length} sources
      </summary>
      <ul className="mt-1 space-y-1 border-l border-rule pl-3">
        {sources.map((source, index) => (
          <li key={`${source.citation_text}-${index}`} className="min-w-0 break-words">
            <SourceAnchor source={source} />
          </li>
        ))}
      </ul>
    </details>
  );
}
