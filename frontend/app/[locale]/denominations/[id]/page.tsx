import type { Metadata } from "next";
import { Link } from "../../../../i18n/navigation";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Container } from "../../_components/_Container";
import { Breadcrumbs } from "../../_components/_Breadcrumbs";
import { Heading } from "../../_components/_Heading";
import { QuizEntryButton } from "../../_components/_QuizEntryButton";
import { SiteFooter } from "../../_components/_SiteFooter";
import { SiteHeader } from "../../_components/_SiteHeader";
import { DenominationFeedback } from "./_DenominationFeedback";
import { fetchPublicDenomination, fetchPublicDenominations, type PublicDenomination, type PublicDenominationSummary } from "../_api";
import { countLabel, groupByImportance, groupByTopic, selectSiblings } from "./_record-data";
import { SiblingNav } from "./_record-nav";
import { StanceGroups } from "./_record-groups";
import { RecordSidebar } from "./_record-sidebar";
export const dynamic = "force-dynamic";
export const runtime = "edge";
interface DenominationPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ from?: string | string[]; view?: string | string[] }>;
}
export async function generateMetadata({ params }: DenominationPageProps): Promise<Metadata> {
  const { id } = await params;
  try {
    const denomination = await fetchPublicDenomination(id);
    if (!denomination) return { title: "Tradition | TheoCompass", robots: { index: false, follow: false } };
    const description = denomination.description === null ? `Where ${denomination.name} stands, question by question.` : denomination.description.slice(0, 155);
    return {
      title: `${denomination.name} | TheoCompass`,
      description,
      openGraph: { title: `${denomination.name} | TheoCompass`, description, siteName: "TheoCompass", type: "article" },
    };
  } catch {
    return { title: "Tradition | TheoCompass" };
  }
}
export default async function DenominationPage({ params, searchParams }: DenominationPageProps) {
  const { id } = await params;
  const query = (await searchParams) ?? {};
  const rawFrom = Array.isArray(query.from) ? query.from[0] : query.from;
  const fromResults = rawFrom === "results";
  const rawView = Array.isArray(query.view) ? query.view[0] : query.view;
  const view: "importance" | "topic" = rawView === "topic" ? "topic" : "importance";
  let denomination: PublicDenomination | null = null;
  let error = false;
  try {
    denomination = await fetchPublicDenomination(id);
  } catch {
    error = true;
  }
  if (!error && denomination === null) notFound();
  if (denomination === null) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <SiteHeader current="/denominations" />
        <Container as="main" id="main-content" width="page" className="flex-1 pb-12 pt-8 md:pt-10">
          <p className="meta">The traditions</p>
          <Heading level={1} size="heading" className="mt-1">That tradition could not be loaded</Heading>
          <p className="mt-2 max-w-[54ch] text-body leading-relaxed text-ink-soft">The record is not reachable right now. The rest of the directory is still there.</p>
          <Link
            href="/denominations"
            className="mt-6 inline-block text-control text-ink-soft underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
          >
            All traditions
          </Link>
        </Container>
        <SiteFooter />
      </div>
    );
  }
  const stances = denomination.stances ?? [];
  const groups = view === "topic" ? groupByTopic(stances) : groupByImportance(stances);
  const citations = stances.reduce((total, stance) => total + stance.sources.answer.length, 0);
  const displayName = denomination.name === "" ? denomination.id : denomination.name;
  let previous: PublicDenominationSummary | null = null;
  let next: PublicDenominationSummary | null = null;
  try {
    const siblings = selectSiblings(await fetchPublicDenominations(), denomination.id);
    previous = siblings.previous;
    next = siblings.next;
  } catch {
    previous = null;
    next = null;
  }
  const heroMeta = [denomination.family, denomination.region_origin].filter((part): part is string => typeof part === "string" && part !== "").join(" · ");
  const familyHref = denomination.family ? `/denominations?family=${encodeURIComponent(denomination.family)}${fromResults ? "&from=results" : ""}` : "/denominations";
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader current="/denominations" />
      <Container as="main" id="main-content" width="page" className="flex-1 pb-12 pt-6 md:pt-8">
        {fromResults && (
          <Link
            href="/christian-denominations"
            className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-control text-ink-soft transition-colors hover:text-ink"
          >
            <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Back to your results
          </Link>
        )}
        <Breadcrumbs
          className="text-control text-ink-soft"
          items={[
            { href: "/denominations", label: "All traditions" },
            ...(denomination.family !== "" ? [{ href: familyHref, label: denomination.family }] : []),
            { label: displayName },
          ]}
        />
        <header className="mt-4 border-t-2 border-b border-rule pb-6 pt-4">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <Heading level={1} size="heading" className="min-w-0 break-words">{displayName}</Heading>
          </div>
          {heroMeta !== "" && <p className="meta mt-2">{heroMeta}</p>}
          <p className="meta mt-1 flex flex-wrap gap-x-2">
            <span>{countLabel(stances.length, "answer", "answers")}</span>
            <span aria-hidden>·</span>
            <span>{view === "topic" ? countLabel(groups.length, "area", "areas") : countLabel(groups.length, "band", "bands")}</span>
            {citations > 0 && (
              <>
                <span aria-hidden>·</span>
                <span>{countLabel(citations, "citation", "citations")}</span>
              </>
            )}
          </p>
          {typeof denomination.description === "string" && denomination.description !== "" && (
            <p className="mt-3 max-w-[68ch] text-body leading-relaxed text-ink-soft">{denomination.description}</p>
          )}
          <div className="mt-4 lg:hidden">
            <QuizEntryButton size="sm">Take the quiz</QuizEntryButton>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="meta">Arrange</span>
            <div className="inline-flex items-center gap-1 rounded-card border border-rule bg-paper-raised p-1">
              {(["importance", "topic"] as const).map((key) => {
                const active = view === key;
                return (
                  <Link
                    key={key}
                    href={`/denominations/${encodeURIComponent(denomination.id)}?view=${key}${fromResults ? "&from=results" : ""}`}
                    aria-current={active ? "true" : undefined}
                    className={[
                      "inline-flex min-h-[44px] items-center rounded-card px-2.5 text-control transition-colors",
                      active ? "bg-muted-soft font-medium text-ink" : "text-ink-soft hover:text-ink",
                    ].join(" ")}
                  >
                    {key === "importance" ? "By importance" : "By topic"}
                  </Link>
                );
              })}
            </div>
            <div className="ml-auto">
              <DenominationFeedback denominationId={denomination.id} denominationName={displayName} trigger="button" label="Feedback" />
            </div>
          </div>
        </header>
        <div className="mt-8 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <RecordSidebar denomination={denomination} groups={groups} fromResults={fromResults} />
          <div className="min-w-0">
            <StanceGroups denomination={denomination} groups={groups} view={view} />
            <SiblingNav previous={previous} next={next} fromResults={fromResults} />
          </div>
        </div>
      </Container>
      <SiteFooter />
    </div>
  );
}
