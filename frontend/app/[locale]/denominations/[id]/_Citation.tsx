import { BookOpen } from "lucide-react";
import { isInferredSource, sourceDisplay } from "../../../../lib/source-display";
import type { PublicSource } from "../_api";
const STRENGTH_LABEL: Record<string, string> = {
  primary: "Official document",
  strong_secondary: "Settled scholarship",
  secondary: "Credible outside source",
  contested: "Contested scholarship",
};
export function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}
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
            className="meta shrink-0 rounded-card border border-dashed border-rule px-1.5 py-[0.05rem] text-ink-soft"
            title="Evidence basis: Inferred basis — no written source; the text is the rationale for the inferred stance"
          >
            Inferred basis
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
export function Citation({
  sources,
  label,
}: {
  sources: PublicSource[] | undefined;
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
            className="meta shrink-0 rounded-card border border-dashed border-rule px-1.5 py-[0.05rem] text-ink-soft"
            title="Inferred basis — no written source; the text explains why this stance was inferred"
          >
            Inferred basis
          </span>
        )}
      </summary>
      <p className="mt-1 text-micro text-ink-soft">
        Evidence basis — how we know this, not how important the belief is.
      </p>
      <ul className="mt-1 space-y-1 border-l border-rule pl-3">
        {sources.map((source, index) => {
          const { secondary } = sourceDisplay(source);
          const strength = source.is_inferred
            ? null
            : STRENGTH_LABEL[source.source_strength ?? "secondary"] ?? source.source_strength;
          return (
            <li key={`${source.citation_text}-${index}`} className="min-w-0 break-words">
              <SourceAnchor source={source} />
              {strength !== null ? (
                <span
                  className="meta ml-1.5 inline-block shrink-0 rounded-card border border-rule px-1.5 py-[0.05rem] align-baseline text-ink-soft"
                  title="Evidence basis — how we know this, not how important the belief is; independent of certainty"
                >
                  {strength}
                </span>
              ) : null}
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
