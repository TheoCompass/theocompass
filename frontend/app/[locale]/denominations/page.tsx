import type { Metadata } from "next";
import { getPathname, Link } from "../../../i18n/navigation";
import { ArrowLeft } from "lucide-react";
import { Container } from "../_components/_Container";
import { SectionIntro } from "../_components/_Heading";
import { SiteHeader } from "../_components/_SiteHeader";
import { SiteFooter } from "../_components/_SiteFooter";
import { QuizEntryButton } from "../_components/_QuizEntryButton";
import { DENOMINATION_COUNT } from "../../../lib/site";
import { fetchPublicDenominations, type PublicDenominationSummary } from "./_api";
import { DirectoryFilters } from "./_DirectoryFilters";
import { PhonePageSize } from "./_PhonePageSize";
import { ActiveFilterChips, DirectoryCard, DirectoryEmpty, DirectoryPagination } from "./_directory-parts";
import { SORT_LABELS, asSort, buildDirectoryHref, buildDirectoryListing, first, resolveStatus, type DirectoryHrefState } from "./_directory-helpers";
export const dynamic = "force-dynamic";
export const runtime = "edge";
const DESCRIPTION = "Every Christian tradition in the TheoCompass quiz, described in its own words: family, origin and where each one stands.";
export const metadata: Metadata = {
  title: "Denominations | TheoCompass",
  description: DESCRIPTION,
  openGraph: { title: "Denominations | TheoCompass", description: DESCRIPTION, siteName: "TheoCompass", type: "website" },
};
interface DenominationsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}
export default async function DenominationsPage({ params: routeParams, searchParams }: DenominationsPageProps) {
  const { locale } = await routeParams;
  const formAction = getPathname({ locale, href: "/denominations" });
  const params = await searchParams;
  const query = first(params.q).trim();
  const family = first(params.family).trim();
  const status = resolveStatus(params);
  const sort = asSort(first(params.sort));
  const fromResults = first(params.from) === "results";
  const compact = first(params.phone) === "1";
  let all: PublicDenominationSummary[] = [];
  let error: string | null = null;
  try {
    all = await fetchPublicDenominations();
  } catch {
    error = "The traditions are not reachable right now. Try again in a moment.";
  }
  const listing = buildDirectoryListing(all, query, family, status, sort, compact, first(params.page));
  const { visible, pageRows, page, totalPages, pageNumbers, start, pageSize, families, activeFilters } = listing;
  const hrefState: DirectoryHrefState = { query, family, status, sort, fromResults, compact, page };
  const href = (overrides: Record<string, string | null> = {}) => buildDirectoryHref(hrefState, overrides);
  const pageLink = (target: number) => href({ page: target > 1 ? String(target) : null });
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader current="/denominations" />
      <PhonePageSize />
      <section aria-label="Traditions introduction" className="border-b border-rule bg-gradient-to-b from-cerulean-50 to-paper">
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
            className="editorial-head"
            level={1}
            size="heading"
            eyebrow="The traditions"
            title="The traditions behind the quiz"
            ledeClassName="max-w-[62ch]"
            lede={<>Browse {DENOMINATION_COUNT} traditions and the answers each one gives.</>}
          />
          {error === null && (
            <div className="mt-4 lg:hidden">
              <QuizEntryButton variant="secondary" size="sm">Take the quiz</QuizEntryButton>
            </div>
          )}
        </Container>
      </section>
      <Container as="main" id="main-content" width="page" className="flex-1 pb-12 pt-8">
        {error === null && (
          <section aria-labelledby="tradition-filters-title" className="border-y border-rule py-3 md:py-4">
            <h2 id="tradition-filters-title" className="meta caps mb-3 max-md:sr-only">Find a tradition</h2>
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
            {activeFilters && <ActiveFilterChips state={hrefState} href={href} />}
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
            <p className="meta mt-8 leading-relaxed" role="status">{error}</p>
          )}
          {error === null && visible.length === 0 && (
            <DirectoryEmpty
              activeFilters={activeFilters}
              clearHref={href({ q: null, family: null, status: null, sort: null, page: null })}
            />
          )}
          {error === null && pageRows.length > 0 && (
            <ol className="mt-4 grid border-t border-rule lg:grid-cols-2 lg:gap-x-10">
              {pageRows.map((denomination) => (
                <DirectoryCard key={denomination.id} denomination={denomination} fromResults={fromResults} />
              ))}
            </ol>
          )}
          {error === null && visible.length > 0 && (
            <DirectoryPagination page={page} totalPages={totalPages} pageNumbers={pageNumbers} pageLink={pageLink} />
          )}
        </div>
      </Container>
      <SiteFooter />
    </div>
  );
}
