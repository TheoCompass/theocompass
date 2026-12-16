import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import {
  ENTRIES,
  GENERATED_AT,
  splitSections,
} from "../../../lib/changelog";
import { APP_STAGE, APP_VERSION, formatBuildDate } from "../../../lib/site";
import { SectionIntro } from "../_components/_Heading";
import { Container } from "../_components/_Container";
import { SiteHeader } from "../_components/_SiteHeader";
import { SiteFooter } from "../_components/_SiteFooter";
import { ChangelogBrowser } from "./_ChangelogBrowser";

/**
 * What changed, and when.
 *
 * The page is a build-time snapshot rather than a feed: `scripts/build_changelog.mjs`
 * reads the Git history into `lib/changelog.generated.ts`. The server renders
 * the masthead, summary and footer; the browser adds search, kind filters,
 * expandable descriptions and paging over the same entries.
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

export default async function ChangelogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "changelog" });
  const { product, housekeeping } = splitSections(ENTRIES);

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader section="Changelog" current="/changelog" />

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

          {product.length > 0 ? (
            <ChangelogBrowser entries={product} housekeeping={housekeeping} />
          ) : (
            <p className="mt-8 border-t border-rule pt-4 text-body leading-relaxed text-ink-soft">
              {t.rich("empty", {
                code: (chunks) => <code className="text-meta">{chunks}</code>,
              })}
            </p>
          )}
        </div>

        <p className="mt-12 border-t border-rule pt-5 text-micro text-ink-muted">
          {t("generated_from_git", { commits: ENTRIES.length })}
        </p>
      </Container>

      <SiteFooter />
    </div>
  );
}
