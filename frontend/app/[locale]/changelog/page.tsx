import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Link } from "../../../i18n/navigation";
import { ArrowUpRight } from "lucide-react";
import {
  ENTRIES,
  GENERATED_AT,
  changelogTypeMeta,
  groupByMonth,
  splitSections,
  type ChangelogEntry,
  type ChangelogMonth,
} from "../../../lib/changelog";
import { APP_STAGE, APP_VERSION, formatBuildDate } from "../../../lib/site";
import { Heading, SectionIntro } from "../_components/_Heading";
import { Container } from "../_components/_Container";
import { SiteHeader } from "../_components/_SiteHeader";
import { SiteFooter } from "../_components/_SiteFooter";

/**
 * What changed, and when.
 *
 * A build-time snapshot rather than a feed: `scripts/build_changelog.mjs` reads
 * the Git history into `lib/changelog.generated.ts`, and this page renders it
 * as a server component, so the HTML a crawler gets is the same HTML a reader
 * gets. Nothing here fetches, nothing is `"use client"`, and no date or number
 * depends on the reader's clock or locale.
 *
 * The commit subject is the changelog. The project already writes conventional
 * commits with real bodies, so there is no second thing to keep in sync — the
 * page is a view of the repository, not a document about it.
 */

// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Changelog | TheoCompass",
  description:
    "Every change to TheoCompass, newest first: what was added, what was fixed, and the commit it came from.",
  openGraph: {
    title: "Changelog | TheoCompass",
    description:
      "Every change to TheoCompass, newest first: what was added, what was fixed, and the commit it came from.",
    siteName: "TheoCompass",
    type: "website",
  },
};

/** Which catalog key carries the human label for a conventional-commit type. */
const TYPE_KEY: Record<string, string> = {
  feat: "type_added",
  fix: "type_fixed",
  perf: "type_faster",
  docs: "type_docs",
  refactor: "type_refactor",
  merge: "type_merged",
  chore: "type_housekeeping",
  ci: "type_housekeeping",
  build: "type_housekeeping",
};

/** The commit type as a chip, in the roadmap's visual language. */
function TypeChip({ type }: { type: string }) {
  const t = useTranslations("changelog");
  const meta = changelogTypeMeta(type);
  return (
    <span
      className={`meta inline-flex items-center px-1.5 py-0.5 font-semibold ${meta.chip}`}
    >
      {t(TYPE_KEY[type] ?? "type_change")}
    </span>
  );
}

/**
 * One commit.
 *
 * The subject is the entry; the message's opening paragraph is the "why",
 * clamped to three lines so a verbose commit cannot push the list apart — the
 * full message is one click away through the commit link. That clamping is
 * visual only: the text is in the document, which keeps it selectable, findable
 * with the browser's own search, and readable without JavaScript.
 *
 * `id={entry.short}` is what `/roadmap` links to, so a task's "Latest" line can
 * point at the commit that last touched it.
 */
function CommitEntry({ entry }: { entry: ChangelogEntry }) {
  const t = useTranslations("changelog");
  return (
    <li id={entry.short} className="scroll-mt-24 border-t border-rule py-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TypeChip type={entry.type} />
        {entry.scope && (
          <span className="text-micro text-ink-muted">{entry.scope}</span>
        )}
        <time
          dateTime={entry.date}
          className="num ml-auto shrink-0 text-micro text-ink-muted"
        >
          {formatBuildDate(entry.date.slice(0, 10))}
        </time>
      </div>

      <p className="mt-1.5 text-body font-semibold leading-snug text-ink">{entry.subject}</p>

      {entry.lead && (
        <p className="mt-1 line-clamp-3 text-body leading-relaxed text-ink-soft">{entry.lead}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {entry.tasks.map((task) => (
          <Link
            key={task.id}
            href={`/roadmap#${task.id}`}
            title={task.name}
            aria-label={`Task ${task.label}: ${task.name} on the roadmap`}
            className="meta rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
          >
            {t("task_link", { label: task.label })}
          </Link>
        ))}

        <a
          href={`#${entry.short}`}
          aria-label={`Permalink to ${entry.subject}, commit ${entry.short}`}
          className="num text-micro text-ink-muted transition-colors hover:text-ink"
        >
          #{entry.short}
        </a>

        <a
          href={entry.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto inline-flex items-center gap-1 text-micro text-ink-muted transition-colors hover:text-ink"
        >
          {t("commit")}
          <ArrowUpRight aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
        </a>
      </div>
    </li>
  );
}

/**
 * A month of commits.
 *
 * The heading sticks while its own month scrolls past: ten months of entries
 * is long enough that "which month am I in" stops being obvious, and one line
 * of chrome is cheaper than a sidebar. `id={month.key}` ("2026-11") gives every
 * month an anchor of its own, and `scroll-mt-24` keeps a jumped-to commit clear
 * of that heading.
 */
function MonthSection({ month }: { month: ChangelogMonth }) {
  const t = useTranslations("changelog");
  return (
    <section id={month.key} className="scroll-mt-24">
      {/* The masthead is `h-14` plus its 1px `chrome-band` border; parking the
          month bar at `top-14` would tuck it one pixel under that border. */}
      <div className="sticky top-[calc(3.5rem+1px)] z-10 -mx-5 flex items-baseline justify-between gap-3 border-b border-rule bg-paper/95 px-5 py-2 backdrop-blur-md md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
        <Heading level={2}>{month.label}</Heading>
        <span className="meta">{t("change_count", { count: month.entries.length })}</span>
      </div>
      <ol>
        {month.entries.map((entry) => (
          <CommitEntry key={entry.sha} entry={entry} />
        ))}
      </ol>
    </section>
  );
}

export default async function ChangelogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "changelog" });
  const { product, housekeeping } = splitSections(ENTRIES);
  const months = groupByMonth(product);

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader width="article" section="Changelog" current="/changelog" />

      <Container as="main" id="main-content" width="article" className="flex-1 pb-16 md:pb-20">
        <div className="pt-8 md:pt-12">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow={t("eyebrow")}
            title={t("title")}
            ledeClassName="max-w-[54ch]"
            lede={t.rich("lede", {
              code: (chunks) => <code className="text-meta">{chunks}</code>,
            })}
          />

          <dl className="mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-y border-rule py-2.5">
            <div className="flex items-baseline gap-1.5">
              <dt className="meta">{t("current_to")}</dt>
              <dd className="num text-micro text-ink-soft">
                {formatBuildDate(GENERATED_AT.slice(0, 10))}
              </dd>
            </div>
            <div className="flex items-baseline gap-1.5">
              <dt className="meta">{t("changes")}</dt>
              <dd className="num text-micro text-ink-soft">{product.length}</dd>
            </div>
            <div className="flex items-baseline gap-1.5">
              <dt className="meta">{t("build")}</dt>
              <dd className="num text-micro text-ink-soft">
                {APP_VERSION} &middot; {APP_STAGE}
              </dd>
            </div>
          </dl>
        </div>

        {months.length > 0 ? (
          <div className="mt-2">
            {months.map((month) => (
              <MonthSection key={month.key} month={month} />
            ))}
          </div>
        ) : (
          <p className="mt-8 border-t border-rule pt-4 text-body leading-relaxed text-ink-soft">
            {t.rich("empty", {
              code: (chunks) => <code className="text-meta">{chunks}</code>,
            })}
          </p>
        )}

        {housekeeping.length > 0 && (
          <details className="mt-10 border-t border-rule pt-4">
            <summary className="meta select-none transition-colors hover:text-ink">
              {t("housekeeping", { count: housekeeping.length })}
            </summary>
            <p className="mt-2 max-w-[54ch] text-body leading-relaxed text-ink-soft">
              {t("housekeeping_note")}
            </p>
            <ol className="mt-3">
              {housekeeping.map((entry) => (
                <CommitEntry key={entry.sha} entry={entry} />
              ))}
            </ol>
          </details>
        )}

        <p className="mt-12 border-t border-rule pt-5 text-micro text-ink-muted">
          {t("generated_from_git", { commits: ENTRIES.length })}
        </p>
      </Container>

      <SiteFooter />
    </div>
  );
}

