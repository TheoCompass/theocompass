import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  SearchX,
} from "lucide-react";
import { Container } from "../_components/_Container";
import { Heading, SectionIntro } from "../_components/_Heading";
import { SiteHeader } from "../_components/_SiteHeader";
import { SiteFooter } from "../_components/_SiteFooter";
import { Button, ButtonLink, buttonClasses } from "../_components/_Button";
import { ModeratorLink } from "../_components/_ModeratorLink";
import { QuizEntryButton } from "../_components/_QuizEntryButton";
import { DENOMINATION_COUNT } from "../../../lib/site";
import {
  fetchPublicDenominations,
  type PublicDenominationSummary,
} from "./_api";
import { FilterDisclosure } from "./_FilterDisclosure";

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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const PAGE_SIZE = 36;

type SortKey = "name" | "name-desc" | "oldest" | "newest";

/** Which slice of the directory is on screen. All is the default. */
type StatusKey = "all" | "active" | "historic";

const STATUS_OPTIONS: ReadonlyArray<{ key: StatusKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "historic", label: "Historic" },
];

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

export default async function DenominationsPage({ searchParams }: DenominationsPageProps) {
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

  // Counts follow the current search and historic setting, but not the family
  // selection, so every row in the rail keeps a useful number next to it.
  const familyCounts = new Map<string, number>();
  for (const denomination of matching) {
    if (denomination.family === "") continue;
    familyCounts.set(denomination.family, (familyCounts.get(denomination.family) ?? 0) + 1);
  }
  const families = Array.from(familyCounts.keys()).sort((a, b) => a.localeCompare(b));
  if (family !== "" && !families.includes(family)) families.unshift(family);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const requestedPage = Number.parseInt(first(params.page), 10);
  const page = Number.isFinite(requestedPage)
    ? Math.min(Math.max(requestedPage, 1), totalPages)
    : 1;
  const start = (page - 1) * PAGE_SIZE;
  const pageRows = visible.slice(start, start + PAGE_SIZE);

  const activeCount = all.filter((denomination) => denomination.is_active === 1).length;
  const historicCount = all.length - activeCount;
  const activeFilters = query !== "" || family !== "" || status !== "all";

  /** Build a directory URL with the current filters, overriding or removing keys. */
  const href = (overrides: Record<string, string | null> = {}): string => {
    const values: Record<string, string> = {
      q: query,
      family,
      status: status === "all" ? "" : status,
      sort: sort === "name" ? "" : sort,
      from: fromResults ? "results" : "",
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
      <SiteHeader width="page" current="/denominations" actions={<ModeratorLink />} />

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
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Tradition status"
            className="inline-flex flex-wrap items-center gap-1 rounded-card border border-rule bg-paper-raised p-1"
          >
            {STATUS_OPTIONS.map((option) => {
              const active = status === option.key;
              return (
                <Link
                  key={option.key}
                  href={href({ status: option.key === "all" ? null : option.key, page: null })}
                  aria-current={active ? "true" : undefined}
                  className={[
                    "inline-flex min-h-8 items-center gap-1.5 rounded-card px-2.5 text-control transition-colors",
                    active
                      ? "bg-muted-soft font-medium text-ink"
                      : "text-ink-soft hover:bg-muted-soft hover:text-ink",
                  ].join(" ")}
                >
                  {option.label}
                  <span className="num text-meta text-ink-muted">
                    {option.key === "all" ? all.length : option.key === "active" ? activeCount : historicCount}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>

        {family !== "" && (
          <div
            role="status"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-cerulean-200 bg-cerulean-50 px-3 py-2"
          >
            <p className="min-w-0 text-control text-ink">
              <span className="meta mr-2">Family filter</span>
              <span className="font-semibold">{family}</span>
              <span className="ml-2 text-meta text-ink-muted">
                Showing {visible.length} {visible.length === 1 ? "tradition" : "traditions"}
              </span>
            </p>
            <Link
              href={href({ family: null, page: null })}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-control font-medium text-ink underline decoration-rule underline-offset-2 transition-colors hover:decoration-ink"
            >
              Clear family filter
            </Link>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <aside className="hidden lg:block">
            <div className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
              <nav aria-label="Browse by family" className="well p-2">
                <p className="meta caps px-2.5 pb-1.5 pt-1.5">Browse by family</p>
                <Link
                  href={href({ family: null, page: null })}
                  aria-current={family === "" ? "true" : undefined}
                  className={`flex items-center justify-between gap-2 rounded-card border-l-2 px-2.5 py-1.5 text-control transition-colors ${
                    family === ""
                      ? "border-cerulean-900 bg-cerulean-200 font-semibold text-ink"
                      : "border-transparent text-ink-soft hover:bg-muted-soft hover:text-ink"
                  }`}
                >
                  <span>All traditions</span>
                  <span
                    className={`num shrink-0 pl-2 text-meta ${family === "" ? "text-ink" : "text-ink-muted"}`}
                  >
                    {matching.length}
                  </span>
                </Link>
                {families.map((name) => {
                  const active = family === name;
                  return (
                    <Link
                      key={name}
                      href={href({ family: name, page: null })}
                      aria-current={active ? "true" : undefined}
                      className={`flex items-center justify-between gap-2 rounded-card border-l-2 px-2.5 py-1.5 text-control transition-colors ${
                        active
                          ? "border-cerulean-900 bg-cerulean-200 font-semibold text-ink"
                          : "border-transparent text-ink-soft hover:bg-muted-soft hover:text-ink"
                      }`}
                    >
                      <span className="min-w-0 break-words">
                        {name}
                      </span>
                      <span
                        className={`num shrink-0 pl-2 text-meta ${active ? "text-ink" : "text-ink-muted"}`}
                      >
                        {familyCounts.get(name) ?? 0}
                      </span>
                    </Link>
                  );
                })}
                <p className="mt-2 border-t border-rule px-2.5 pb-1 pt-2 text-meta leading-relaxed text-ink-muted">
                  Each record is a summary, not a verdict.
                </p>
              </nav>
            </div>
          </aside>

          <div className="min-w-0">
            <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-2 lg:hidden">
              <Link
                href={href({ family: null, page: null })}
                aria-current={family === "" ? "true" : undefined}
                className={`shrink-0 rounded-card border px-2.5 py-1.5 text-control transition-colors ${
                  family === ""
                    ? "border-cerulean-900 bg-cerulean-200 font-semibold text-ink"
                    : "border-rule bg-paper-raised text-ink-soft hover:text-ink"
                }`}
              >
                All
              </Link>
              {families.map((name) => {
                const active = family === name;
                return (
                  <Link
                    key={name}
                    href={href({ family: name, page: null })}
                    aria-current={active ? "true" : undefined}
                    className={`shrink-0 rounded-card border px-2.5 py-1.5 text-control transition-colors ${
                      active
                        ? "border-cerulean-900 bg-cerulean-200 font-semibold text-ink"
                        : "border-rule bg-paper-raised text-ink-soft hover:text-ink"
                    }`}
                  >
                    {name}
                  </Link>
                );
              })}
            </div>

            <FilterDisclosure active={activeFilters}>
            <form method="get" action="/denominations">
              {fromResults && <input type="hidden" name="from" value="results" />}
              {status !== "all" && <input type="hidden" name="status" value={status} />}
              {family !== "" && <input type="hidden" name="family" value={family} />}
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                <label className="min-w-0 flex-1 sm:basis-64">
                  <span className="meta block">Name</span>
                  <input
                    type="search"
                    name="q"
                    defaultValue={query}
                    placeholder="Search the traditions"
                    className="field mt-1.5 w-full bg-paper px-3 py-2 text-body text-ink placeholder:text-ink-muted"
                  />
                </label>

                <label className="min-w-0 flex-1 sm:basis-44">
                  <span className="meta block">Sort</span>
                  <select
                    name="sort"
                    defaultValue={sort}
                    className="field mt-1.5 w-full bg-paper px-2.5 py-2 text-control text-ink"
                  >
                    {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                      <option key={key} value={key}>
                        {SORT_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:pb-2">

                  <Button type="submit" variant="secondary" size="sm" className="w-full sm:w-auto">
                    Filter
                  </Button>

                  {activeFilters && (
                    <Link
                      href={href({
                        q: null,
                        family: null,
                        status: null,
                        sort: null,
                        page: null,
                      })}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-meta text-ink-muted transition-colors hover:text-ink"
                    >
                      Clear all filters
                    </Link>
                  )}
                </div>
              </div>
            </form>
            </FilterDisclosure>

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
              <ol className="mt-6 grid gap-3 md:grid-cols-2">
                {pageRows.map((denomination) => {
                  const meta = metaLine(denomination);
                  return (
                    <li key={denomination.id} className="min-w-0">
                      <Link
                        href={`/denominations/${encodeURIComponent(denomination.id)}${fromResults ? "?from=results" : ""}`}
                        className="card lift group flex h-full min-w-0 flex-col p-4 shadow-plate hover:bg-paper"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="meta caps min-w-0 flex-1 truncate">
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
                          <p className="mt-1 line-clamp-3 text-control leading-relaxed text-ink-soft">
                            {denomination.short_description}
                          </p>
                        )}
                        <div className="mt-auto flex min-w-0 items-center justify-between gap-3 border-t border-rule pt-3">
                          <span className="meta min-w-0 truncate">{meta}</span>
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
                <p className="meta">
                  Showing {start + 1}–{Math.min(start + PAGE_SIZE, visible.length)} of{" "}
                  {visible.length}
                </p>

                {totalPages > 1 && (
                  <nav aria-label="Directory pages" className="flex items-center gap-1">
                    {page > 1 ? (
                      <ButtonLink
                        href={pageLink(page - 1)}
                        variant="secondary"
                        size="sm"
                        className="px-2"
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
                          className: "pointer-events-none px-2 opacity-50",
                        })}
                      >
                        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                    )}

                    <span className="meta px-1 sm:hidden">
                      Page {page} of {totalPages}
                    </span>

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
                        className="px-2"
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
                          className: "pointer-events-none px-2 opacity-50",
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
        </div>
      </Container>

      <SiteFooter />
    </div>
  );
}
