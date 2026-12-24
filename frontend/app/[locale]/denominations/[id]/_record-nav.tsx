import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import type { PublicDenominationSummary } from "../_api";
export function SiblingNav({ previous, next, fromResults }: {
  previous: PublicDenominationSummary | null;
  next: PublicDenominationSummary | null;
  fromResults: boolean;
}) {
  if (previous === null && next === null) return null;
  const hrefFor = (id: string) => `/denominations/${encodeURIComponent(id)}${fromResults ? "?from=results" : ""}`;
  const nameOf = (row: PublicDenominationSummary) => (row.name === "" ? row.id : row.name);
  return (
    <nav aria-label="More traditions" className="mt-10 border-t border-rule pt-6">
      <p className="meta caps">Continue reading</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {previous !== null ? (
          <Link href={hrefFor(previous.id)} className="card lift group p-4 shadow-plate hover:bg-paper">
            <span className="meta flex items-center gap-1">
              <ArrowLeft aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Previous
            </span>
            <span className="mt-1 block text-control font-semibold text-ink">{nameOf(previous)}</span>
            <span className="meta mt-0.5 block">{previous.family}</span>
          </Link>
        ) : (
          <span />
        )}
        {next !== null && (
          <Link href={hrefFor(next.id)} className="card lift group p-4 text-right shadow-plate hover:bg-paper sm:col-start-2">
            <span className="meta flex items-center justify-end gap-1">
              Next
              <ArrowRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            </span>
            <span className="mt-1 block text-control font-semibold text-ink">{nameOf(next)}</span>
            <span className="meta mt-0.5 block">{next.family}</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
