import type { Metadata } from "next";
import { getPathname, Link } from "../../../i18n/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  SearchX,
  X,
} from "lucide-react";
import { Container } from "../_components/_Container";
import { Heading, SectionIntro } from "../_components/_Heading";
import { SiteHeader } from "../_components/_SiteHeader";
import { SiteFooter } from "../_components/_SiteFooter";
import { ButtonLink, buttonClasses } from "../_components/_Button";
import { QuizEntryButton } from "../_components/_QuizEntryButton";
import { DENOMINATION_COUNT } from "../../../lib/site";
import {
  fetchPublicDenominations,
  type PublicDenominationSummary,
} from "./_api";
import { DirectoryFilters } from "./_DirectoryFilters";
import { PhonePageSize } from "./_PhonePageSize";

/**
 * The traditions the quiz compares you against, as a public directory.
 *
 * Rendered and filtered on the server, because the filters are a plain GET
 * form: `?family=Baptist&q=reformed&status=historic` is a link a reader can send to
 * someone else, and the page works with JavaScript switched off. A client-side
 * fetch would have made both of those untrue for a list that is already the most
 * crawler-facing part of the site.
 *
 * `force-dynamic` is what keeps `next build` free of the worker: without it
 * Next would try to render this page at build time and fail in a checkout where
 * the API has never started.
 */

export const dynamic = "force-dynamic";
// Cloudflare Pages has no Node server; serve the directory from the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Denominations | TheoCompass",
  description:
    "Every Christian tradition in the TheoCompass quiz, described in its own words: family, origin and where each one stands.",
  openGraph: {
    title: "Denominations | TheoCompass",
    description:
      "Every Christian tradition in the TheoCompass quiz, described in its own words: family, origin and where each one stands.",
    siteName: "TheoCompass",
    type: "website",
  },
};

interface DenominationsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const PAGE_SIZE = 36;

type SortKey = "name" | "name-desc" | "oldest" | "newest";

/** Which slice of the directory is on screen. All is the default. */
type StatusKey = "all" | "active" | "historic";

const SORT_LABELS: Record<SortKey, string> = {
  name: "Name A–Z",
  "name-desc": "Name Z–A",
  oldest: "Oldest first",
  newest: "Newest first",
};

/** A search param may arrive once or many times; the first value is the one the reader meant. */
function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function asSort(value: string): SortKey {
  return value === "name-desc" || value === "oldest" || value === "newest" ? value : "name";
}

function founded(denomination: PublicDenominationSummary): number | null {
  if (denomination.founded_year === null || denomination.founded_year === undefined) {
    return null;
  }
  // The source stores display text such as "c. 30 AD", "1054 AD / 1965",
  // or "19th" for a century. Parse a year for ordering; keep the source
  // string untouched in the API and on the record sheet.
  const text = String(denomination.founded_year);
  const century = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/i);
  if (century !== null) {
    return (Number(century[1]) - 1) * 100 + 50;
  }
  const match = text.match(/\d{1,4}/);
  if (match === null) return null;
  const year = Number(match[0]);
  return Number.isFinite(year) ? year : null;
}

function sortRows(rows: PublicDenominationSummary[], sort: SortKey): PublicDenominationSummary[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    if (sort === "oldest" || sort === "newest") {
      const ay = founded(a);
      const by = founded(b);
      if (ay === null && by === null) return a.name.localeCompare(b.name);
      if (ay === null) return 1;
      if (by === null) return -1;
      return sort === "oldest" ? ay - by : by - ay;
    }
    return sort === "name-desc"
      ? b.name.localeCompare(a.name)
      : a.name.localeCompare(b.name);
  });
  return sorted;
}

/** The caps line under a name: region, founding year, and whether it is historic. */
function metaLine(denomination: PublicDenominationSummary): string {
  const parts: string[] = [];
  if (denomination.region_origin) parts.push(denomination.region_origin);
  const year = founded(denomination);
  if (year !== null) parts.push(`Founded ${year}`);
  return parts.join(" · ");
}

export default async function DenominationsPage({ params: routeParams, searchParams }: DenominationsPageProps) {
  const { locale } = await routeParams;
  const formAction = getPathname({ locale, href: "/denominations" });
  const params = await searchParams;
  const family = first(params.family).trim();
  const query = first(params.q).trim();
  const statusParam = first(params.status);
  const status: StatusKey =
    statusParam === "active" || statusParam === "historic"
      ? statusParam
      : statusParam === "all"
        ? "all"
        : first(params.historic) === "1"
          ? "historic"
          : "all";
  const sort = asSort(first(params.sort));
  const fromResults = first(params.from) === "results";
  // Phones show half as many cards at a time; PhonePageSize keeps this URL
  // parameter in sync with the viewport (see the component for why).
  const compact = first(params.phone) === "1";
  const pageSize = compact ? 18 : PAGE_SIZE;

  let all: PublicDenominationSummary[] = [];
  let error: string | null = null;
  try {
    all = await fetchPublicDenominations();
  } catch {
    // A worker that is asleep is a message on the page, not a stack trace over it.
    error = "The traditions are not reachable right now. Try again in a moment.";
  }

  const needle = query.toLowerCase();
  const matchesQuery = (denomination: PublicDenominationSummary) => {
    if (needle !== "" && !denomination.name.toLowerCase().includes(needle)) return false;
    return true;
  };

  // The search and historic setting narrow the whole directory; the family
  // selection only narrows the list itself. Keeping those two sets apart is what
  // lets "All traditions" keep the full count while a family is open.
  const matchesStatus = (denomination: PublicDenominationSummary) => {
    if (status === "active") return denomination.is_active === 1;
    if (status === "historic") return denomination.is_active === 0;
    return true;
  };
  const matching = all.filter(matchesQuery).filter(matchesStatus);
  const visible = sortRows(
    family === "" ? matching : matching.filter((denomination) => denomination.family === family),
    sort,
  );

  // Families are a property of the whole directory, not of the current query:
  // a list that loses its other options while you narrow is harder to undo.
  const families = Array.from(
    new Set(all.map((denomination) => denomination.family).filter((name) => name !== "")),
  ).sort((a, b) => a.localeCompare(b));
  if (family !== "" && !families.includes(family)) families.unshift(family);

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const requestedPage = Number.parseInt(first(params.page), 10);
  const page = Number.isFinite(requestedPage)
    ? Math.min(Math.max(requestedPage, 1), totalPages)
    : 1;
  const start = (page - 1) * pageSize;
  const pageRows = visible.slice(start, start + pageSize);

  const activeFilters = query !== "" || family !== "" || status !== "all" || sort !== "name";

  /** Build a directory URL with the current filters, overriding or removing keys. */
  const href = (overrides: Record<string, string | null> = {}): string => {
    const values: Record<string, string> = {
      q: query,
      family,
      status: status === "all" ? "" : status,
      sort: sort === "name" ? "" : sort,
      from: fromResults ? "results" : "",
      phone: compact ? "1" : "",
      page: page > 1 ? String(page) : "",
    };
    for (const [key, value] of Object.entries(overrides)) {
      if (value === null) delete values[key];
      else values[key] = value;
    }
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) {
      if (value !== "") search.set(key, value);
    }
    const suffix = search.toString();
    return suffix === "" ? "/denominations" : `/denominations?${suffix}`;
  };

  const pageLink = (target: number) => href({ page: target > 1 ? String(target) : null });

  // Seven numbers at most, centred on the page in view and clamped to the ends.
  const pageNumbers: number[] = [];
  let numberStart = Math.max(1, page - 3);
  const numberEnd = Math.min(totalPages, numberStart + 6);
  numberStart = Math.max(1, numberEnd - 6);
  for (let n = numberStart; n <= numberEnd; n += 1) pageNumbers.push(n);

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader current="/denominations" />
      <PhonePageSize />

      <section
        aria-label="Traditions introduction"
        className="border-b border-rule bg-gradient-to-b from-cerulean-50 to-paper"
      >
        <Container width="page" className="py-8 md:py-10">
          {fromResults && (
            <Link
              href="/christian-denominations"
              className="mb-4 inline-flex items-center gap-1.5 text-control text-ink-soft transition-colors hover:text-ink"
            >
              <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Back to your results
            </Link>
          )}

          <SectionIntro
            level={1}
            size="heading"
            eyebrow="The traditions"
            title="The traditions behind the quiz"
            ledeClassName="max-w-[62ch]"
            lede={<>Browse {DENOMINATION_COUNT} traditions and the answers each one gives.</>}
          />

          {error === null && (
            <div className="mt-4 lg:hidden">
              <QuizEntryButton variant="secondary" size="sm">
                Take the quiz
              </QuizEntryButton>
            </div>
          )}
        </Container>
      </section>

      <Container as="main" id="main-content" width="page" className="flex-1 pb-12 pt-8">
        {error === null && (
          <section aria-labelledby="tradition-filters-title" className="well p-3 md:p-4">
            <h2 id="tradition-filters-title" className="meta caps mb-3 max-md:sr-only">
              Find a tradition
            </h2>
            <DirectoryFilters
              action={formAction}
              query={query}
              family={family}
              families={families}
              status={status}
              sort={sort}
              sortLabels={SORT_LABELS}
              fromResults={fromResults}
              phone={compact}
            />

            {activeFilters && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-rule pt-3">
                <span className="meta">Active filters</span>
                {query !== "" && (
                  <Link
                    href={href({ q: null, page: null })}
                    aria-label={`Remove search filter: ${query}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-card border border-rule bg-paper px-3 text-control text-ink transition-colors hover:border-cerulean-900"
                  >
                    Search: “{query}”
                    <X aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
                  </Link>
                )}
                {family !== "" && (
                  <Link
                    href={href({ family: null, page: null })}
                    aria-label={`Remove family filter: ${family}`}
                    className="inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-card border border-rule bg-paper px-3 text-control text-ink transition-colors hover:border-cerulean-900"
                  >
                    <span className="min-w-0 truncate">Family: {family}</span>
                    <X aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  </Link>
                )}
                {status !== "all" && (
                  <Link
                    href={href({ status: null, page: null })}
                    aria-label={`Remove status filter: ${status}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-card border border-rule bg-paper px-3 text-control capitalize text-ink transition-colors hover:border-cerulean-900"
                  >
                    Status: {status}
                    <X aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
                  </Link>
                )}
                {sort !== "name" && (
                  <Link
                    href={href({ sort: null, page: null })}
                    aria-label={`Remove sort: ${SORT_LABELS[sort]}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-card border border-rule bg-paper px-3 text-control text-ink transition-colors hover:border-cerulean-900"
                  >
                    Sort: {SORT_LABELS[sort]}
                    <X aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
                  </Link>
                )}
                <Link
                  href={href({ q: null, family: null, status: null, sort: null, page: null })}
                  className="inline-flex min-h-[44px] items-center px-1 text-control font-medium text-ink underline decoration-rule underline-offset-2 transition-colors hover:decoration-ink"
                >
                  Clear all filters
                </Link>
              </div>
            )}
          </section>
        )}

        {error === null && (
          <p className="meta mt-4" role="status">
            {visible.length === 0
              ? `No traditions match · ${all.length} in the directory`
              : `Showing ${start + 1}–${Math.min(start + pageSize, visible.length)} of ${visible.length} ${visible.length === 1 ? "tradition" : "traditions"}${activeFilters ? ` matching · ${all.length} in total` : ""}`}
          </p>
        )}

        <div className="min-w-0">
            {error !== null && (
              <p className="meta mt-8 leading-relaxed" role="status">
                {error}
              </p>
            )}

            {error === null && visible.length === 0 && (
              <div className="well mt-6 p-8 text-center">
                <SearchX aria-hidden className="mx-auto h-6 w-6 text-ink-muted" strokeWidth={1.5} />
                <p className="mt-2 text-body leading-relaxed text-ink-soft">
                  {activeFilters
                    ? "No tradition matches those filters."
                    : "No traditions have been published yet."}
                </p>
                {activeFilters && (
                  <Link
                    href={href({
                      q: null,
                      family: null,
                      status: null,
                      sort: null,
                      page: null,
                    })}
                    className={buttonClasses({ variant: "secondary", size: "sm", className: "mt-4" })}
                  >
                    Clear all filters
                  </Link>
                )}
              </div>
            )}

            {error === null && pageRows.length > 0 && (
              <ol className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {pageRows.map((denomination) => {
                  const meta = metaLine(denomination);
                  return (
                    <li key={denomination.id} className="min-w-0">
                      <Link
                        href={`/denominations/${encodeURIComponent(denomination.id)}${fromResults ? "?from=results" : ""}`}
                        className="card lift group flex h-full min-w-0 flex-col p-4 shadow-plate hover:bg-paper"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="meta caps min-w-0 flex-1 whitespace-normal break-words leading-tight">
                            {denomination.family === "" ? "Tradition" : denomination.family}
                          </span>
                          <ArrowUpRight
                            aria-hidden
                            className="ml-auto h-4 w-4 shrink-0 text-ink-muted transition-colors group-hover:text-ink"
                            strokeWidth={1.75}
                          />
                        </div>
                        <Heading level={2} size="sub" className="mt-2 break-words text-ink">
                          {denomination.name === "" ? denomination.id : denomination.name}
                        </Heading>
                        {denomination.short_description !== "" && (
                          <p className="mt-1 text-control leading-relaxed text-ink-soft">
                            {denomination.short_description}
                          </p>
                        )}
                        <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-rule pt-3">
                          <span className="meta min-w-0 whitespace-normal break-words">{meta}</span>
                          {denomination.is_active === 0 && (
                            <span className="meta shrink-0">Historic</span>
                          )}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}

            {error === null && visible.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                {totalPages > 1 && (
                  <p className="meta">
                    Page {page} of {totalPages}
                  </p>
                )}

                {totalPages > 1 && (
                  <nav aria-label="Directory pages" className="flex items-center gap-1">
                    {page > 1 ? (
                      <ButtonLink
                        href={pageLink(page - 1)}
                        variant="secondary"
                        size="sm"
                        className="min-w-[44px] px-2"
                        aria-label="Previous page"
                      >
                        <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                      </ButtonLink>
                    ) : (
                      <span
                        aria-hidden
                        className={buttonClasses({
                          variant: "secondary",
                          size: "sm",
                          className: "min-w-[44px] pointer-events-none px-2 opacity-50",
                        })}
                      >
                        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                    )}

                    {pageNumbers.map((n) =>
                      n === page ? (
                        <span
                          key={n}
                          aria-current="page"
                          className="num hidden h-10 min-w-10 items-center justify-center rounded-card bg-muted-soft px-2 text-control font-medium text-ink sm:inline-flex"
                        >
                          {n}
                        </span>
                      ) : (
                        <Link
                          key={n}
                          href={pageLink(n)}
                          className="num hidden h-10 min-w-10 items-center justify-center rounded-card px-2 text-control text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink sm:inline-flex"
                        >
                          {n}
                        </Link>
                      ),
                    )}

                    {page < totalPages ? (
                      <ButtonLink
                        href={pageLink(page + 1)}
                        variant="secondary"
                        size="sm"
                        className="min-w-[44px] px-2"
                        aria-label="Next page"
                      >
                        <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                      </ButtonLink>
                    ) : (
                      <span
                        aria-hidden
                        className={buttonClasses({
                          variant: "secondary",
                          size: "sm",
                          className: "min-w-[44px] pointer-events-none px-2 opacity-50",
                        })}
                      >
                        <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                    )}
                  </nav>
                )}
              </div>
            )}
        </div>
      </Container>

      <SiteFooter />
    </div>
  );
}
