import type { Metadata } from "next";
import Image from "next/image";
import { ArrowDown } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "../../i18n/navigation";
import {
  APP_STAGE,
  APP_VERSION,
  DENOMINATION_COUNT,
  SITE_TITLE,
  formatBuildDate,
  siteDescription,
} from "../../lib/site";
import { FINGERPRINT_AXIS_COUNT } from "./christian-denominations/_constants";
import { LiveStats } from "./_components/_LiveStats";
import { FoundingMembers } from "./_components/_FoundingMembers";
import { HeroStats } from "./_components/_HeroStats";
import { RoadmapMilestones } from "./_components/_RoadmapMilestones";
import { TraditionsPreview } from "./_components/_TraditionsPreview";
import { Heading, SectionIntro } from "./_components/_Heading";
import { Section } from "./_components/_Section";
import { Container } from "./_components/_Container";
import { SiteHeader } from "./_components/_SiteHeader";
import { SiteFooter } from "./_components/_SiteFooter";
import { SupportCallout } from "./_components/_SupportCallout";
import { ButtonLink } from "./_components/_Button";
import { QuizEntryButton } from "./_components/_QuizEntryButton";
export const runtime = "edge";
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    title: SITE_TITLE,
    description: siteDescription(FINGERPRINT_AXIS_COUNT),
    siteName: "TheoCompass",
    type: "website",
    url: "/",
  },
};
export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      {/* 1. Header - one chrome band, the same one every page wears */}
      <SiteHeader current="/" />

      <main id="main-content">
        {/* 2a. Hero - the banner, compressed. One artwork layer at every width,
            cropped to the viewport, behind a navy radial and a gradient that
            carries the type; the figures under the pitch are the argument. */}
        <div className="relative flex w-full flex-col items-center justify-center overflow-hidden">
        <div className="absolute inset-0 z-0 bg-[radial-gradient(120%_100%_at_50%_0%,#2c5175_0%,#1d3557_55%,#14273f_100%)]" />

        {/* `fill` + `object-cover` crops the frame to the viewport rather than
            letterboxing it: the compass sits at the centre of the artwork, so
            the middle of the image is the part worth keeping at every width. */}
        <div className="absolute inset-0 z-0">
          <Image
            src="/banner.avif"
            alt=""
            fill
            sizes="100vw"
            priority
            className="object-cover object-center opacity-50 md:opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-cerulean-900/45 via-cerulean-900/60 to-cerulean-900" />
        </div>

        {/* Spotlit and grained: the artwork reads as a lit surface, not a photo. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(48%_40%_at_50%_16%,rgba(168,218,220,0.20),transparent_72%)]"
        />
        <div aria-hidden="true" className="grain pointer-events-none absolute inset-0 z-0" />

        <Container width="page" className="relative z-10 py-14 md:py-20 lg:py-28">
          <div className="grid items-end gap-12 lg:grid-cols-12 lg:gap-8">
          <div className="flex flex-col items-start lg:col-span-8">
          {/* Punch on navy: a 20% fill reads as a lit label instead of a chip.
              The ping is killed by the global reduced-motion guard. */}
          <span
            className="meta mb-5 inline-flex animate-fade-in-up items-center gap-2 rounded-card border border-punch-500/50 bg-punch-500/20 px-3 py-1.5 font-semibold text-paper"
            style={{ animationFillMode: "both" }}
          >
            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-punch-300 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-punch-500" />
            </span>
            {t("beta_badge", { version: APP_VERSION, stage: APP_STAGE.toLowerCase() })}
          </span>

          <Heading
            level={1}
            className="max-w-4xl animate-fade-in-up text-balance text-paper"
            style={{ animationDelay: "70ms", animationFillMode: "both" }}
          >
            {t.rich("hero_title", {
              accent: (chunks) => <span className="text-cerulean-300">{chunks}</span>,
            })}
          </Heading>

          <p
            className="mt-6 max-w-2xl animate-fade-in-up text-body leading-relaxed text-cerulean-100"
            style={{ animationDelay: "140ms", animationFillMode: "both" }}
          >
            {t.rich("hero_lead", {
              count: DENOMINATION_COUNT,
              axes: FINGERPRINT_AXIS_COUNT,
              strong: (chunks) => (
                <strong className="font-semibold text-paper">{chunks}</strong>
              ),
            })}
          </p>

          <HeroStats tone="inverse" align="start" />

          <div
            className="mt-9 flex w-full animate-fade-in-up flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center"
            style={{ animationDelay: "220ms", animationFillMode: "both" }}
          >
            <QuizEntryButton tone="inverse" className="w-full px-6 sm:w-auto">
              {t("take_the_quiz")}
            </QuizEntryButton>
            <ButtonLink
              href="#roadmap"
              variant="ghost"
              tone="inverse"
              icon={ArrowDown}
              iconPosition="end"
              className="w-full px-4 sm:w-auto"
            >
              {t("what_comes_next")}
            </ButtonLink>
          </div>
          </div>

          <aside
            aria-label={t("beta_card_eyebrow")}
            className="hidden border-l border-cerulean-300/35 pl-7 lg:col-span-3 lg:col-start-10 lg:block"
          >
            <p className="meta text-cerulean-200">{t("beta_card_eyebrow")}</p>
            <dl className="mt-5 space-y-5">
              <div className="border-b border-cerulean-300/25 pb-4">
                <dt className="num font-display text-heading font-semibold leading-none text-cerulean-300">
                  {FINGERPRINT_AXIS_COUNT}
                </dt>
                <dd className="meta mt-2 text-cerulean-200">{t("fact_dimensions")}</dd>
              </div>
              <div className="border-b border-cerulean-300/25 pb-4">
                <dt className="num font-display text-heading font-semibold leading-none text-paper">
                  {t("fact_questions_count")}
                </dt>
                <dd className="meta mt-2 text-cerulean-200">{t("fact_questions")}</dd>
              </div>
              <div>
                <dt className="num font-display text-heading font-semibold leading-none text-paper">
                  {DENOMINATION_COUNT}
                </dt>
                <dd className="meta mt-2 text-cerulean-200">{t("fact_traditions")}</dd>
              </div>
            </dl>
          </aside>
          </div>
        </Container>
        </div>

      {/* 3. The one live product - a single card, not a pitch deck */}
      <Section id="products" width="reading">
        <div className="editorial-panel reveal-static p-5 md:p-9">
          <SectionIntro
            eyebrow={t("beta_card_eyebrow")}
            title={t("beta_card_title")}
            lede={t("beta_card_lede", { count: DENOMINATION_COUNT })}
          />

          <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-rule pt-5 sm:grid-cols-3 lg:grid-cols-5">
            <div className="flex flex-col">
              <dt className="meta">{t("fact_dimensions")}</dt>
              <dd className="num order-first text-control font-semibold text-ink">{FINGERPRINT_AXIS_COUNT}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="meta">{t("fact_questions")}</dt>
              <dd className="num order-first text-control font-semibold text-ink">{t("fact_questions_count")}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="meta">{t("fact_traditions")}</dt>
              <dd className="num order-first text-control font-semibold text-ink">{DENOMINATION_COUNT}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="meta">{t("account_needed")}</dt>
              <dd className="order-first text-control font-semibold text-ink">{t("fact_no")}</dd>
            </div>
            {/* The build date is a fact about the product like the rest of this
                row, and the most trust-relevant one: it is the claim "we keep
                correcting this" in a form a reader can check. It comes from
                lib/site.ts, the same constant the downloaded cards print, so a
                stale build is visible in review instead of plausible, and it
                links to /changelog, where the corrections themselves are.
                A change count used to ride beside it ("N changes in 30 days").
                It was the one figure in the row about the process rather than
                the product, and it turned a list of facts into a dashboard; the
                history is one click away and dated at its source. */}
            <div className="col-span-2 flex flex-col sm:col-span-1">
              <dt className="meta">{t("fact_updated")}</dt>
              <dd className="num order-first text-control font-semibold text-ink">
                <Link
                  href="/changelog"
                  className="underline decoration-rule-strong underline-offset-2 hover:decoration-ink"
                >
                  {formatBuildDate()}
                </Link>
              </dd>
            </div>
          </dl>

        </div>

        <LiveStats />
      </Section>

      {/* 4. Founding members - the launch offer as an email capture */}
      <FoundingMembers variant="home" />

      {/* 5. Support - a small, direct invitation before the traditions */}
      <SupportCallout />

      {/* 6. The traditions - families from the public API, one request after mount */}
      <TraditionsPreview />

      {/* 7. Roadmap - three milestones here, the eight phases on /roadmap */}
      <RoadmapMilestones />

      {/* 7. Footer - one component, shared with the results page, so the verse,
          the link row and the project line cannot drift apart again. */}
      </main>

      <SiteFooter />

      {/*
        The sticky phone call to action used to live here: a navy bar at z-40 with
        `pb-16` on the page to keep it off the footer. It was a second copy of the
        hero's only action, it sat under the consent bar on a first visit, and it
        overlapped the very link it duplicated. The hero and the masthead both
        carry the action, and the drawer repeats it a thumb away.
      */}
    </div>
  );
}
