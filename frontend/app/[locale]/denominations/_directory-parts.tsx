import { Link } from "../../../i18n/navigation";
import { ArrowUpRight, ChevronLeft, ChevronRight, SearchX, X } from "lucide-react";
import type { ReactNode } from "react";
import { Heading } from "../_components/_Heading";
import { ButtonLink, buttonClasses } from "../_components/_Button";
import type { PublicDenominationSummary } from "./_api";
import { SORT_LABELS, metaLine, type DirectoryHrefState } from "./_directory-helpers";
const filterClass =
  "inline-flex min-h-[44px] items-center gap-1.5 rounded-card border border-rule bg-paper px-3 text-control text-ink transition-colors hover:border-cerulean-900";
const removeIcon = <X aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />;
export function ActiveFilterChips({ state, href }: { state: DirectoryHrefState; href: (overrides: Record<string, string | null>) => string }) {
  const { query, family, status, sort } = state;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-rule pt-3">
      <span className="meta">Active filters</span>
      {query !== "" && (
        <Link href={href({ q: null, page: null })} aria-label={`Remove search filter: ${query}`} className={filterClass}>
          Search: “{query}”
          {removeIcon}
        </Link>
      )}
      {family !== "" && (
        <Link href={href({ family: null, page: null })} aria-label={`Remove family filter: ${family}`} className={`${filterClass} max-w-full`}>
          <span className="min-w-0 truncate">Family: {family}</span>
          <X aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        </Link>
      )}
      {status !== "all" && (
        <Link href={href({ status: null, page: null })} aria-label={`Remove status filter: ${status}`} className={`${filterClass} capitalize`}>
          Status: {status}
          {removeIcon}
        </Link>
      )}
      {sort !== "name" && (
        <Link href={href({ sort: null, page: null })} aria-label={`Remove sort: ${SORT_LABELS[sort]}`} className={filterClass}>
          Sort: {SORT_LABELS[sort]}
          {removeIcon}
        </Link>
      )}
      <Link
        href={href({ q: null, family: null, status: null, sort: null, page: null })}
        className="inline-flex min-h-[44px] items-center px-1 text-control font-medium text-ink underline decoration-rule underline-offset-2 transition-colors hover:decoration-ink"
      >
        Clear all filters
      </Link>
    </div>
  );
}
export function DirectoryCard({ denomination, fromResults }: { denomination: PublicDenominationSummary; fromResults: boolean }) {
  return (
    <li className="min-w-0 border-b border-rule">
      <Link
        href={`/denominations/${encodeURIComponent(denomination.id)}${fromResults ? "?from=results" : ""}`}
        className="catalog-row group flex h-full min-w-0 flex-col px-2 py-5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cerulean-600"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="meta caps min-w-0 flex-1 whitespace-normal break-words leading-tight">
            {denomination.family === "" ? "Tradition" : denomination.family}
          </span>
          <ArrowUpRight aria-hidden className="ml-auto h-4 w-4 shrink-0 text-ink-muted transition-colors group-hover:text-cerulean-700" strokeWidth={1.75} />
        </div>
        <Heading level={2} size="heading" className="mt-2.5 break-words text-ink">
          {denomination.name === "" ? denomination.id : denomination.name}
        </Heading>
        {denomination.short_description !== "" && (
          <p className="mt-2.5 max-w-[62ch] text-control leading-relaxed text-ink-soft">{denomination.short_description}</p>
        )}
        <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-4">
          <span className="meta min-w-0 whitespace-normal break-words">{metaLine(denomination)}</span>
          {denomination.is_active === 0 && <span className="meta shrink-0">Historic</span>}
        </div>
      </Link>
    </li>
  );
}
export function DirectoryEmpty({ activeFilters, clearHref }: { activeFilters: boolean; clearHref: string }) {
  return (
    <div className="mt-6 border-y border-rule px-6 py-12 text-center">
      <SearchX aria-hidden className="mx-auto h-6 w-6 text-ink-muted" strokeWidth={1.5} />
      <p className="mt-2 text-body leading-relaxed text-ink-soft">
        {activeFilters ? "No tradition matches those filters." : "No traditions have been published yet."}
      </p>
      {activeFilters && (
        <Link href={clearHref} className={buttonClasses({ variant: "secondary", size: "sm", className: "mt-4" })}>
          Clear all filters
        </Link>
      )}
    </div>
  );
}
function PagerButton({ href, label, disabled, children }: { href?: string; label?: string; disabled?: string; children: ReactNode }) {
  if (href === undefined) {
    return (
      <span aria-hidden className={disabled}>
        {children}
      </span>
    );
  }
  return (
    <ButtonLink href={href} variant="secondary" size="sm" className="min-w-[44px] px-2" aria-label={label}>
      {children}
    </ButtonLink>
  );
}
export function DirectoryPagination({ page, totalPages, pageNumbers, pageLink }: { page: number; totalPages: number; pageNumbers: number[]; pageLink: (target: number) => string }) {
  const disabledClass = buttonClasses({ variant: "secondary", size: "sm", className: "min-w-[44px] pointer-events-none px-2 opacity-50" });
  const pageItem = "num hidden h-10 min-w-10 items-center justify-center rounded-card px-2 text-control sm:inline-flex";
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
      {totalPages > 1 && (
        <p className="meta">
          Page {page} of {totalPages}
        </p>
      )}
      {totalPages > 1 && (
        <nav aria-label="Directory pages" className="flex items-center gap-1">
          <PagerButton href={page > 1 ? pageLink(page - 1) : undefined} label="Previous page" disabled={disabledClass}>
            <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          </PagerButton>
          {pageNumbers.map((n) =>
            n === page ? (
              <span key={n} aria-current="page" className={`${pageItem} bg-muted-soft font-medium text-ink`}>
                {n}
              </span>
            ) : (
              <Link key={n} href={pageLink(n)} className={`${pageItem} text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink`}>
                {n}
              </Link>
            ),
          )}
          <PagerButton href={page < totalPages ? pageLink(page + 1) : undefined} label="Next page" disabled={disabledClass}>
            <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          </PagerButton>
        </nav>
      )}
    </div>
  );
}
