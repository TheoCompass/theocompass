import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, ChevronRight } from "lucide-react";
import { Container } from "../../_components/_Container";
import { Heading } from "../../_components/_Heading";
import { ModeratorLink } from "../../_components/_ModeratorLink";
import { QuizEntryButton } from "../../_components/_QuizEntryButton";
import { SiteFooter } from "../../_components/_SiteFooter";
import { SiteHeader } from "../../_components/_SiteHeader";
import {
  QUIZ_CATEGORY_COLORS,
  QUIZ_CATEGORY_COLORS_DEFAULT,
  QUIZ_CATEGORY_LABELS,
  QUIZ_CATEGORY_SHORT_LABELS,
  TIER_DESCRIPTIONS,
  TIER_LABELS,
  tierPlate,
} from "../../christian-denominations/_constants";
import { ExpandAll } from "./_ExpandAll";
import { DenominationFeedback } from "./_DenominationFeedback";
import { StanceLabel } from "./_StanceLabel";
import {
  fetchPublicDenomination,
  fetchPublicDenominations,
  type PublicDenomination,
  type PublicDenominationSummary,
  type PublicSource,
  type PublicStance,
} from "../_api";

/**
 * One tradition, in its own words.
 *
 * Two rules shape the page. The first is that the worker's importance-first
 * order is the default reading: five essentiality bands, each internally in
 * topic order, with a By topic switch for readers who want the older shape. The
 * second is that the page never invents a claim of its own — a stance with a
 * citation links to it, and a stance without one says "Coming soon" and offers a
 * route to send the missing source, rather than looking silently uncited.
 *
 * The groups are native details with the first band open, so a 125-stance record
 * stays scannable without a client component driving it. The rail on the left is
 * how a reader moves through the bands.
 */

export const dynamic = "force-dynamic";
// Cloudflare Pages has no Node server; serve the record from the edge.
export const runtime = "edge";

interface DenominationPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ from?: string | string[]; view?: string | string[] }>;
}

/** The category heading's label, from the one map the quiz already uses. */
function categoryLabel(code: string): string {
  return QUIZ_CATEGORY_LABELS[code] ?? (code === "" ? "Other" : code);
}

/** A stable fragment id for a category anchor. */
function categoryId(code: string): string {
  const slug = code
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `category-${slug === "" ? "other" : slug}`;
}

/** One band or one topic, with the stances that belong to it. */
interface StanceGroup {
  id: string;
  label: string;
  description: string;
  count: number;
  /** Tailwind accent classes taken from the category ramp. */
  dot: string;
  stances: PublicStance[];
}

/** Importance ascending, with unrated last, then a stable question order. */
function byImportance(a: PublicStance, b: PublicStance): number {
  const left = typeof a.importance === "number" ? a.importance : Number.POSITIVE_INFINITY;
  const right = typeof b.importance === "number" ? b.importance : Number.POSITIVE_INFINITY;
  if (left !== right) return left - right;
  if (a.category_code !== b.category_code) return a.category_code.localeCompare(b.category_code);
  return a.question_id.localeCompare(b.question_id);
}

/** The five essentiality bands, plus a final band for an unrated stance. */
function groupByImportance(stances: PublicStance[]): StanceGroup[] {
  const bands: StanceGroup[] = TIER_LABELS.map((label, tier) => ({
    id: `importance-${tier}`,
    label,
    description: TIER_DESCRIPTIONS[tier],
    count: 0,
    dot: tier === 0 ? "bg-ink" : "bg-ink-muted",
    stances: [],
  }));

  const unrated: StanceGroup = {
    id: "importance-unrated",
    label: "Not rated",
    description: "No importance has been recorded for these answers yet.",
    count: 0,
    dot: "bg-ink-muted",
    stances: [],
  };

  for (const stance of [...stances].sort(byImportance)) {
    const tier = typeof stance.importance === "number" ? stance.importance : null;
    const group = tier !== null && bands[tier] ? bands[tier] : unrated;
    group.stances.push(stance);
    group.count += 1;
  }

  return [...bands, unrated].filter((group) => group.stances.length > 0);
}

/** The nine topics in the canonical category order the quiz uses. */
function groupByTopic(stances: PublicStance[]): StanceGroup[] {
  const order = Object.keys(QUIZ_CATEGORY_LABELS);
  const groups = new Map<string, StanceGroup>();

  for (const stance of [...stances].sort(byImportance)) {
    const code = stance.category_code;
    const tone = QUIZ_CATEGORY_COLORS[code] ?? QUIZ_CATEGORY_COLORS_DEFAULT;
    let group = groups.get(code);
    if (!group) {
      group = {
        id: categoryId(code),
        label: categoryLabel(code),
        description: "",
        count: 0,
        dot: tone.dot,
        stances: [],
      };
      groups.set(code, group);
    }
    group.stances.push(stance);
    group.count += 1;
  }

  return Array.from(groups.values()).sort((a, b) => {
    const left = order.indexOf(a.stances[0]?.category_code ?? "");
    const right = order.indexOf(b.stances[0]?.category_code ?? "");
    if (left === -1 && right === -1) return a.label.localeCompare(b.label);
    if (left === -1) return 1;
    if (right === -1) return -1;
    return left - right;
  });
}

/** A source citation long enough to identify, short enough to sit in a row. */
function shorten(text: string, max = 60): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function Badge({ children }: { children: string }) {
  return (
    <span className="meta rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft">
      {children}
    </span>
  );
}

/** Only http(s) links become anchors; anything else is printed, so a stray scheme cannot navigate. */
function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

function SourceAnchor({ source, label }: { source: PublicSource; label?: string }) {
  const text = shorten(source.citation_text, 44);
  if (!isHttpUrl(source.url)) {
    return (
      <span
        title={source.citation_text}
        aria-label={label ? `${label}: ${source.citation_text}` : undefined}
        className="text-meta text-ink-muted"
      >
        {text}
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
function Citation({
  sources,
  label,
}: {
  sources: PublicSource[];
  /** What this citation is for, e.g. "Citation for certainty". */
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

function StanceRow({
  stance,
  showCategory,
  denominationId,
  denominationName,
}: {
  stance: PublicStance;
  showCategory: boolean;
  denominationId: string;
  denominationName: string;
}) {
  const sources = stance.sources ?? { answer: [], certainty: [], importance: [] };
  const importance =
    typeof stance.importance === "number" ? stance.importance : null;
  const importanceLabel = importance === null ? null : TIER_LABELS[importance];
  const tone = QUIZ_CATEGORY_COLORS[stance.category_code] ?? QUIZ_CATEGORY_COLORS_DEFAULT;
  const category =
    QUIZ_CATEGORY_SHORT_LABELS[stance.category_code] ??
    (stance.category_code === "" ? "General" : stance.category_code);
  const blank = stance.answer_text.trim() === "";
  const answerParts = (stance.answer_parts ?? [])
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const shownAnswerParts =
    answerParts.length > 0 ? answerParts : blank ? [] : [stance.answer_text];
  const labels = stance.answer_labels ?? [];
  const descriptions = stance.answer_descriptions ?? [];
  const labelled = labels
    .map((label, index) => ({ label: label.trim(), description: (descriptions[index] ?? "").trim() }))
    .filter((entry) => entry.label !== "");
  return (
    <li className="rounded-card border border-rule bg-paper-raised p-4 shadow-plate sm:p-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-10">
        <div className="min-w-0">
          {showCategory && (
            <p className="meta flex items-center gap-1.5">
              <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
              {category}
            </p>
          )}
          <p
            className={[
              "text-control font-medium leading-relaxed text-ink-soft",
              showCategory ? "mt-2" : "",
            ].join(" ")}
          >
            {stance.question_text}
          </p>
        </div>

        <div className={`min-w-0 border-l-2 ${tone.border} pl-4 sm:pl-5`}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="meta">Their answer</p>
            {!blank && (
              <DenominationFeedback
                denominationId={denominationId}
                denominationName={denominationName}
                questionId={stance.question_id}
                questionText={stance.question_text}
                answerParts={shownAnswerParts}
                initialField="inaccurate"
                trigger="link"
                label="Feedback on this answer"
              />
            )}
          </div>

          {blank ? (
            <>
              <p className="mt-1 text-body font-semibold leading-relaxed text-ink-muted">
                No answer recorded
              </p>
              <p className="mt-1 max-w-[62ch] text-control leading-relaxed text-ink-muted">
                Treated as neutral in the match: midpoint 50 on every axis, certainty 0, importance 2.
              </p>
            </>
          ) : (
            <>
              {shownAnswerParts.length > 1 ? (
                <ul className="mt-1 max-w-[62ch] list-disc space-y-1.5 pl-5 text-body font-semibold leading-relaxed text-ink marker:text-ink-muted">
                  {shownAnswerParts.map((part, index) => (
                    <li key={`${index}-${part}`}>{part}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 max-w-[62ch] text-body font-semibold leading-relaxed text-ink">
                  {shownAnswerParts[0] ?? stance.answer_text}
                </p>
              )}

              {labelled.length > 0 && <StanceLabel entries={labelled} />}

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-2.5">
                {stance.certainty !== "" && (
                  <span className="flex items-center gap-1.5">
                    <span className="meta">Certainty</span>
                    <Badge>{stance.certainty}</Badge>
                    <Citation sources={sources.certainty} label="Citation for certainty" />
                  </span>
                )}

                {importance !== null && importanceLabel !== null && (
                  <span className="flex items-center gap-1.5">
                    <span className="meta">Importance</span>
                    <span
                      title={TIER_DESCRIPTIONS[importance]}
                      className={`meta rounded-card border border-rule px-1.5 py-[0.05rem] text-ink ${tierPlate(importance)}`}
                    >
                      {importanceLabel}
                    </span>
                    <Citation sources={sources.importance} label="Citation for importance" />
                  </span>
                )}

                <span className="flex items-center gap-1.5">
                  <span className="meta">Sources</span>
                  {sources.answer.length > 0 ? (
                    <Citation sources={sources.answer} label="Citation for answer" />
                  ) : (
                    <>
                      <span className="text-meta text-ink-muted">Coming soon</span>
                      <DenominationFeedback
                        denominationId={denominationId}
                        denominationName={denominationName}
                        questionId={stance.question_id}
                        questionText={stance.question_text}
                        answerParts={shownAnswerParts}
                        initialField="source"
                        trigger="link"
                        label="Suggest a source"
                      />
                    </>
                  )}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export async function generateMetadata({ params }: DenominationPageProps): Promise<Metadata> {
  const { id } = await params;
  try {
    const denomination = await fetchPublicDenomination(id);
    if (!denomination) {
      return { title: "Tradition | TheoCompass", robots: { index: false, follow: false } };
    }
    const description =
      denomination.description === null
        ? `Where ${denomination.name} stands, question by question.`
        : denomination.description.slice(0, 155);
    return {
      title: `${denomination.name} | TheoCompass`,
      description,
      openGraph: {
        title: `${denomination.name} | TheoCompass`,
        description,
        siteName: "TheoCompass",
        type: "article",
      },
    };
  } catch {
    // The page below reports the failure; a metadata fetch must not be the thing
    // that turns a slow worker into a crashed route.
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
        <SiteHeader width="page" current="/denominations" actions={<ModeratorLink />} />
        <Container as="main" id="main-content" width="page" className="flex-1 pb-12 pt-8 md:pt-10">
          <p className="meta">The traditions</p>
          <Heading level={1} size="heading" className="mt-1">
            That tradition could not be loaded
          </Heading>
          <p className="mt-2 max-w-[54ch] text-body leading-relaxed text-ink-soft">
            The record is not reachable right now. The rest of the directory is still there.
          </p>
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
  const citations = stances.reduce(
    (total, stance) =>
      total +
      stance.sources.answer.length +
      stance.sources.certainty.length +
      stance.sources.importance.length,
    0,
  );

  // Siblings are a courtesy, not a requirement: a directory that is asleep must
  // not take the record down with it.
  let siblings: PublicDenominationSummary[] = [];
  try {
    const all = await fetchPublicDenominations();
    siblings = all
      .filter((row) => row.is_active === 1)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    siblings = [];
  }
  const siblingIndex = siblings.findIndex((row) => row.id === denomination.id);
  const previous = siblingIndex > 0 ? siblings[siblingIndex - 1] : null;
  const next = siblingIndex >= 0 && siblingIndex < siblings.length - 1 ? siblings[siblingIndex + 1] : null;

  const heroMeta = [denomination.family, denomination.region_origin]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(" · ");

  const familyHref = denomination.family
    ? `/denominations?family=${encodeURIComponent(denomination.family)}${fromResults ? "&from=results" : ""}`
    : "/denominations";

  const recordHref = (recordId: string) =>
    `/denominations/${encodeURIComponent(recordId)}${fromResults ? "?from=results" : ""}`;

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader width="page" current="/denominations" actions={<ModeratorLink />} />

      <Container as="main" id="main-content" width="page" className="flex-1 pb-12 pt-6 md:pt-8">
        {fromResults && (
          <Link
            href="/christian-denominations"
            className="mb-4 inline-flex min-h-6 items-center gap-1.5 text-control text-ink-soft transition-colors hover:text-ink"
          >
            <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Back to your results
          </Link>
        )}

        <nav aria-label="Breadcrumb" className="text-control text-ink-soft">
          <ol className="flex min-w-0 flex-wrap items-center gap-1.5">
            <li>
              <Link
                href="/denominations"
                className="inline-flex min-h-6 items-center transition-colors hover:text-ink"
              >
                All traditions
              </Link>
            </li>
            {denomination.family !== "" && (
              <>
                <li aria-hidden>
                  <ChevronRight className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                </li>
                <li className="min-w-0">
                  <Link
                    href={familyHref}
                    className="inline-flex min-h-6 items-center transition-colors hover:text-ink"
                  >
                    {denomination.family}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden>
              <ChevronRight className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
            </li>
            <li aria-current="page" className="min-w-0 truncate text-ink">
              {denomination.name === "" ? denomination.id : denomination.name}
            </li>
          </ol>
        </nav>

        <header className="mt-4 border-b border-rule pb-6">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <Heading level={1} size="heading" className="min-w-0 break-words">
              {denomination.name === "" ? denomination.id : denomination.name}
            </Heading>
          </div>

          {heroMeta !== "" && <p className="meta mt-2">{heroMeta}</p>}

          <p className="meta mt-1 flex flex-wrap gap-x-2">
            <span>{countLabel(stances.length, "answer", "answers")}</span>
            <span aria-hidden>·</span>
            <span>
              {view === "topic"
                ? countLabel(groups.length, "area", "areas")
                : countLabel(groups.length, "band", "bands")}
            </span>
            <span aria-hidden>·</span>
            {citations > 0 ? (
              <span>{countLabel(citations, "citation", "citations")}</span>
            ) : (
              <span>Sources coming soon</span>
            )}
          </p>

          {typeof denomination.description === "string" && denomination.description !== "" && (
            <p className="mt-3 max-w-[68ch] text-body leading-relaxed text-ink-soft">
              {denomination.description}
            </p>
          )}

          <div className="mt-4 lg:hidden">
            <QuizEntryButton size="sm">
              Take the quiz
            </QuizEntryButton>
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
                      "inline-flex min-h-8 items-center rounded-card px-2.5 text-control transition-colors",
                      active ? "bg-muted-soft font-medium text-ink" : "text-ink-soft hover:text-ink",
                    ].join(" ")}
                  >
                    {key === "importance" ? "By importance" : "By topic"}
                  </Link>
                );
              })}
            </div>
            <div className="ml-auto">
              <DenominationFeedback
                denominationId={denomination.id}
                denominationName={denomination.name === "" ? denomination.id : denomination.name}
                trigger="button"
                label="Feedback"
              />
            </div>
          </div>
        </header>

        <div className="mt-8 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <aside className="hidden lg:block">
            <div className="card sticky top-20 p-4 shadow-plate">
              <p className="meta caps">The record</p>
              <dl className="mt-2 space-y-2 text-control">
                <div>
                  <dt className="meta">Family</dt>
                  <dd className="mt-0.5">
                    <Link
                      href={familyHref}
                      className="inline-flex min-h-6 items-center text-ink-soft transition-colors hover:text-ink"
                    >
                      {denomination.family === "" ? "Not recorded" : denomination.family}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="meta">Region</dt>
                  <dd className="mt-0.5 text-ink-soft">
                    {denomination.region_origin ?? "Not recorded"}
                  </dd>
                </div>
                {denomination.founded_year !== null && denomination.founded_year !== "" && (
                  <div>
                    <dt className="meta">Founded</dt>
                    <dd className="mt-0.5 text-ink-soft">{denomination.founded_year}</dd>
                  </div>
                )}
                <div>
                  <dt className="meta">Status</dt>
                  <dd className="mt-0.5 text-ink-soft">
                    {denomination.is_active === 0 ? "Historic" : "Active"}
                  </dd>
                </div>
              </dl>

              {groups.length > 0 && (
                <nav aria-label="Sections" className="mt-4 border-t border-rule pt-3">
                  <p className="meta caps">On this page</p>
                  <ul className="mt-1.5 space-y-0.5">
                    {groups.map((group) => (
                      <li key={group.id}>
                        <a
                          href={`#${group.id}`}
                          className="flex items-start justify-between gap-2 rounded-card px-1.5 py-1 text-control leading-snug text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
                        >
                          <span className="flex min-w-0 items-start gap-1.5">
                            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${group.dot}`} />
                            <span className="min-w-0">{group.label}</span>
                          </span>
                          <span className="num shrink-0 text-meta text-ink-muted">{group.count}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}

            </div>
          </aside>

          <div className="min-w-0">
            {groups.length > 0 && (
              <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-2 lg:hidden">
                {groups.map((group) => (
                  <a
                    key={group.id}
                    href={`#${group.id}`}
                    className="shrink-0 rounded-card border border-rule bg-paper-raised px-2.5 py-1.5 text-control text-ink-soft transition-colors hover:text-ink"
                  >
                    {group.label}{" "}
                    <span className="num text-meta text-ink-muted">{group.count}</span>
                  </a>
                ))}
              </div>
            )}

            <section aria-label="Where they stand">
              {stances.length === 0 ? (
                <div className="well p-4">
                  <p className="text-body leading-relaxed text-ink-soft">
                    No answers have been recorded for this tradition yet.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="meta">
                      {view === "importance"
                        ? "Core dogma first. The first band is open."
                        : "Grouped by topic, each group in importance order."}
                    </p>
                    <ExpandAll />
                  </div>

                  <div className="space-y-3">
                    {groups.map((group, index) => (
                      <details
                        key={group.id}
                        id={group.id}
                        data-stance-group
                        open={index === 0}
                        className="group scroll-mt-24 rounded-card border border-rule bg-paper-raised"
                      >
                        <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
                          <span
                            aria-hidden
                            className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${group.dot}`}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-body font-semibold leading-snug text-ink">
                              {group.label}
                            </span>
                            {group.description !== "" && (
                              <span className="mt-0.5 block text-meta leading-relaxed text-ink-muted">
                                {group.description}
                              </span>
                            )}
                          </span>
                          <span className="num shrink-0 text-meta text-ink-muted">
                            {countLabel(group.count, "answer", "answers")}
                          </span>
                          <ChevronDown
                            aria-hidden
                            className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
                            strokeWidth={1.75}
                          />
                        </summary>

                        <ul className="space-y-3 rounded-b-card border-t border-rule bg-muted-soft p-3 sm:p-4">
                          {group.stances.map((stance) => (
                            <StanceRow
                              key={stance.question_id}
                              stance={stance}
                              showCategory={view === "importance"}
                              denominationId={denomination.id}
                              denominationName={
                                denomination.name === "" ? denomination.id : denomination.name
                              }
                            />
                          ))}
                        </ul>
                      </details>
                    ))}
                  </div>
                </>
              )}
            </section>

            {(previous !== null || next !== null) && (
              <nav aria-label="More traditions" className="mt-10 border-t border-rule pt-6">
                <p className="meta caps">Continue reading</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {previous !== null ? (
                    <Link
                      href={recordHref(previous.id)}
                      className="card lift group p-4 shadow-plate hover:bg-paper"
                    >
                      <span className="meta flex items-center gap-1">
                        <ArrowLeft aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Previous
                      </span>
                      <span className="mt-1 block text-control font-semibold text-ink">
                        {previous.name === "" ? previous.id : previous.name}
                      </span>
                      <span className="meta mt-0.5 block">{previous.family}</span>
                    </Link>
                  ) : (
                    <span />
                  )}

                  {next !== null && (
                    <Link
                      href={recordHref(next.id)}
                      className="card lift group p-4 text-right shadow-plate hover:bg-paper sm:col-start-2"
                    >
                      <span className="meta flex items-center justify-end gap-1">
                        Next
                        <ArrowRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </span>
                      <span className="mt-1 block text-control font-semibold text-ink">
                        {next.name === "" ? next.id : next.name}
                      </span>
                      <span className="meta mt-0.5 block">{next.family}</span>
                    </Link>
                  )}
                </div>
              </nav>
            )}
          </div>
        </div>
      </Container>

      <SiteFooter />
    </div>
  );
}
