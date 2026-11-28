import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { CERTAINTY_MARK, CERTAINTY_SLOTS, SURFACE } from "../lib/palette";
import {
  APP_STAGE,
  APP_VERSION,
  DENOMINATION_COUNT,
  SITE_TITLE,
  formatBuildDate,
  siteDescription,
} from "../lib/site";
import { CHANGELOG_SUMMARY } from "../lib/changelog-tasks.generated";
import { FINGERPRINT_AXIS_COUNT } from "./christian-denominations/_constants";
import { LiveStats } from "./_components/_LiveStats";
import { HeroStats } from "./_components/_HeroStats";
import { QuizAccuracy } from "./_components/_QuizAccuracy";
import { RoadmapMilestones } from "./_components/_RoadmapMilestones";
import { Heading, SectionIntro } from "./_components/_Heading";
import { Section } from "./_components/_Section";
import { Container } from "./_components/_Container";
import { SiteHeader } from "./_components/_SiteHeader";
import { ButtonLink } from "./_components/_Button";

/**
 * The landing page, reworked for a phone first.
 *
 * Three things were doing damage: a full-bleed photo behind a 68vh hero, an
 * 800px vertical timeline you had to scroll past to reach anything, and a
 * "Support the Project" section that repeated a link already in the footer. The
 * photo stays: it was a 2.4 MB PNG, and the fault was the file, not the picture,
 * so it is back at 2400x1000 AVIF (109 KB) cropped to the viewport behind the
 * type. The roadmap is a snap carousel on phones and a numbered timeline from
 * md up, and every call to action is the same accent.
 *
 * The roadmap section is `<RoadmapMilestones />` rather than markup here: the
 * milestones are shared with `/roadmap`, and the hand-written phases that used
 * to live in this file disagreed with the real plan.
 *
 * It is a server component. The drawer is `_MobileMenu` and the feature list is
 * four native `<details>`, which were the only two reasons it needed state.
 */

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


/**
 * The four things the beta adds, each with a miniature of the real thing.
 *
 * This was four flat <li> rows: the plainest block on the page, describing the
 * most visual part of the product. The previews below are drawn from the same
 * palette and the same marks the app itself uses — family hues, the axis rail
 * with its gap band, the essentiality ramp — so the section shows the product
 * instead of listing it. No images, no data, nothing extra to download.
 */
const FEATURES = [
  {
    title: `${DENOMINATION_COUNT} denominations`,
    body: "The full theological database, spanning every major branch of Christianity with sourced descriptions.",
  },
  {
    title: "Results you can read",
    body: "A compass you can tap, a 14-axis fingerprint with real contrast, and a label cloud that separates how sure you are from how essential the belief is.",
  },
  {
    title: "Side-by-side comparison",
    body: "Expand any tradition to see axis-by-axis agreement with your own profile: where you overlap, and where you diverge.",
  },
  {
    title: "Shareable cards",
    body: "Download your summary, labels or fingerprint as an image. No account, no email, nothing stored.",
  },
] as const;

const PREVIEW_HUES = ["#b56576", "#8e7ab5", "#5b7fb5", "#4f9d9b", "#6b9a58", "#cf7a45", "#c8963e"];

/** Hand-placed so the swarm has gaps instead of a grid (no layout randomness). */
const PREVIEW_DOTS: Array<[number, number]> = [
  [6, 22], [16, 54], [26, 16], [24, 78], [34, 40], [40, 8], [44, 64], [52, 26],
  [56, 84], [60, 46], [66, 14], [70, 70], [78, 38], [82, 58], [86, 20], [92, 78],
  [12, 38], [30, 62], [48, 12], [64, 92], [88, 46], [96, 30],
];

function BetaDatabasePreview() {
  return (
    <div className="relative h-24 w-full" aria-hidden="true">
      {PREVIEW_DOTS.map(([x, y], i) => (
        <span
          key={`${x}-${y}`}
          className="absolute h-1.5 w-1.5 rounded-full"
          style={{ left: `${x}%`, top: `${y}%`, backgroundColor: PREVIEW_HUES[i % PREVIEW_HUES.length] }}
        />
      ))}
    </div>
  );
}

function BetaCompassPreview() {
  return (
    <div className="chart-grid relative h-24 w-full bg-paper" aria-hidden="true">
      <span className="absolute left-1/2 top-0 h-full w-px bg-rule" />
      <span className="absolute left-0 top-1/2 h-px w-full bg-rule" />
      <span className="absolute h-1.5 w-1.5 rounded-full bg-[#b56576]" style={{ left: "24%", top: "28%" }} />
      <span className="absolute h-1.5 w-1.5 rounded-full bg-[#6b9a58]" style={{ left: "70%", top: "22%" }} />
      <span className="absolute h-1.5 w-1.5 rounded-full bg-[#c8963e]" style={{ left: "34%", top: "72%" }} />
      <span className="absolute h-1.5 w-1.5 rounded-full bg-cerulean-600" style={{ left: "78%", top: "66%" }} />
      {/* You: punch fill, navy ring, and the breathing halo from the real chart */}
      <span
        className="halo-breathe absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-punch-500"
        style={{ left: "56%", top: "50%" }}
      />
      <span
        className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cerulean-900 bg-punch-500"
        style={{ left: "56%", top: "50%" }}
      />
    </div>
  );
}

const PREVIEW_AXES = [
  { label: "Theology", you: 34, them: 68 },
  { label: "Practice", you: 58, them: 51 },
];

function BetaComparePreview() {
  return (
    <div className="w-full space-y-3" aria-hidden="true">
      {PREVIEW_AXES.map((axis) => {
        const gap = Math.abs(axis.them - axis.you);
        return (
          <div key={axis.label}>
            <div className="mb-1 flex items-baseline justify-between">
              <span className="meta">{axis.label}</span>
              <span className="font-mono text-micro text-ink-muted">{gap} apart</span>
            </div>
            <div className="relative h-2 w-full bg-muted-soft">
              <span
                className="absolute top-0 h-full"
                style={{
                  left: `${Math.min(axis.you, axis.them)}%`,
                  width: `${gap}%`,
                  backgroundColor: "#7d5ba6",
                  opacity: 0.3,
                }}
              />
              <span
                className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-paper bg-cerulean-900"
                style={{ left: `${axis.you}%` }}
              />
              <span
                className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-cerulean-900 bg-paper-raised"
                style={{ left: `${axis.them}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const PREVIEW_CARDS = [
  { text: "The Trinity", tier: "Core Dogma", filled: 3 },
  { text: "Believer’s baptism", tier: "Secondary", filled: 2 },
  { text: "Women’s ordination", tier: "Non-Essential", filled: 1 },
];

function BetaExportPreview() {
  return (
    <div className="w-full rounded-card border border-rule bg-paper-raised" aria-hidden="true">
      <div className="flex items-center justify-between bg-cerulean-900 px-2 py-1.5">
        <span className="font-display text-micro text-paper">TheoCompass</span>
        <span className="h-1 w-1 rounded-full bg-punch-500" />
      </div>
      <div className="space-y-1 p-2">
        {PREVIEW_CARDS.map((card) => (
          <div
            key={card.text}
            className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-card border border-rule bg-paper-raised px-1.5 py-1"
          >
            <span className="text-micro leading-tight text-ink">{card.text}</span>
            <span className="shrink-0 rounded-card bg-muted-soft px-1 py-0.5 text-micro font-semibold leading-none text-ink-soft">
              {card.tier}
            </span>
            {/* Three ticks, matching CERTAINTY_SLOTS: three slots, four states.
                The colours are imported, not literals: this preview was the last
                place in the app that spelled the cerulean out by hand. */}
            <span className="ml-auto flex items-end gap-[2px]">
              {Array.from({ length: CERTAINTY_SLOTS }, (_, slot) => (
                <span
                  key={slot}
                  className="h-1.5 w-[3px]"
                  style={{
                    backgroundColor: slot < card.filled ? CERTAINTY_MARK : SURFACE.ruleStrong,
                  }}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const BETA_PREVIEWS = [BetaDatabasePreview, BetaCompassPreview, BetaComparePreview, BetaExportPreview];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      {/* 1. Header - one chrome band, the same one every page wears */}
      <SiteHeader current="/" />

      {/* 2. Hero - the banner, compressed. One artwork layer at every width,
          cropped to the viewport, behind a navy radial and a gradient that
          carries the type; the figures under the pitch are the argument. */}
      <main
        id="main-content"
        className="relative flex w-full flex-col items-center justify-center overflow-hidden"
      >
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

        <Container
          width="article"
          className="relative z-10 flex flex-col items-center py-14 text-center md:py-24"
        >
          {/* Punch on navy: a 20% fill reads as a lit label instead of a chip.
              The ping is killed by the global reduced-motion guard. */}
          <span
            className="meta mb-5 inline-flex animate-fade-in-up items-center gap-2 border border-punch-500/50 bg-punch-500/20 px-3 py-1.5 font-semibold text-paper"
            style={{ animationFillMode: "both" }}
          >
            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-punch-300 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-punch-500" />
            </span>
            {APP_VERSION} {APP_STAGE.toLowerCase()}
          </span>

          <Heading
            level={1}
            className="animate-fade-in-up text-paper"
            style={{ animationDelay: "70ms", animationFillMode: "both" }}
          >
            Find your theological <span className="text-cerulean-300">alignment.</span>
          </Heading>

          <p
            className="mx-auto mt-5 max-w-xl animate-fade-in-up text-body leading-relaxed text-cerulean-100"
            style={{ animationDelay: "140ms", animationFillMode: "both" }}
          >
            Match your beliefs against{" "}
            <strong className="font-bold text-paper">
              {DENOMINATION_COUNT} Christian denominations
            </strong>{" "}
            across {FINGERPRINT_AXIS_COUNT} dimensions. We look at{" "}
            <strong className="font-bold text-paper">what</strong> you believe, your certainty, and
            your posture toward everyone else.
          </p>

          <HeroStats tone="inverse" />

          <div
            className="mt-8 flex w-full animate-fade-in-up flex-col items-center gap-3 sm:w-auto sm:flex-row"
            style={{ animationDelay: "220ms", animationFillMode: "both" }}
          >
            <ButtonLink href="/christian-denominations" tone="inverse" className="w-full px-6 sm:w-auto">
              Take the quiz
            </ButtonLink>
            <ButtonLink href="#roadmap" variant="ghost" tone="inverse" className="w-full px-4 sm:w-auto">
              What comes next
            </ButtonLink>
          </div>
        </Container>
      </main>


      {/* 3. The one live product - a single card, not a pitch deck */}
      <Section id="products">
        <div className="reveal-static rounded-card border border-rule bg-paper-raised p-5 md:p-8">
          <SectionIntro
            eyebrow="Now in open beta"
            title="Denomination alignment quiz"
            lede={`${DENOMINATION_COUNT} Christian denominations across history, from Apostolic to Pentecostal. Answer honestly and the compass shows where you sit, the fingerprint shows how strongly you hold it, and the label cloud names the beliefs underneath.`}
          />

          <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-rule pt-4 text-meta">
            <div className="flex items-baseline gap-1.5">
              <dt className="text-ink-muted">Dimensions</dt>
              <dd className="num font-mono font-semibold text-ink">{FINGERPRINT_AXIS_COUNT}</dd>
            </div>
            <div className="flex items-baseline gap-1.5">
              <dt className="text-ink-muted">Questions</dt>
              <dd className="num font-mono font-semibold text-ink">30&ndash;120</dd>
            </div>
            <div className="flex items-baseline gap-1.5">
              <dt className="text-ink-muted">Traditions</dt>
              <dd className="num font-mono font-semibold text-ink">{DENOMINATION_COUNT}</dd>
            </div>
            <div className="flex items-baseline gap-1.5">
              <dt className="text-ink-muted">Account needed</dt>
              <dd className="font-semibold text-ink">No</dd>
            </div>
            {/* The build date is a fact about the product like the rest of this
                row, and the most trust-relevant one: it is the claim "we keep
                correcting this" in a form a reader can check. It comes from
                lib/site.ts, the same constant the downloaded cards print, so a
                stale build is visible in review instead of plausible.

                The link and the count are that same claim with evidence
                attached: the date says when, `/changelog` says what, and the
                number makes "changes most weeks" checkable instead of
                adjectival. Both come from the generated file, so the count
                cannot drift from the page it points at. */}
            <div className="flex items-baseline gap-1.5">
              <dt className="text-ink-muted">Updated</dt>
              <dd className="num font-mono font-semibold text-ink">
                <Link
                  href="/changelog"
                  className="underline decoration-rule-strong underline-offset-2 hover:decoration-ink"
                >
                  {formatBuildDate()}
                  <span className="font-sans font-normal text-ink-muted">
                    {" · "}
                    {CHANGELOG_SUMMARY.last30d} changes in 30 days →
                  </span>
                </Link>
              </dd>
            </div>
            {/* Appears once enough readers have compared their top match with
                their own church; see _QuizAccuracy.tsx. Shares the panel's
                fetch. */}
            <QuizAccuracy />
          </dl>

          <ButtonLink href="/christian-denominations" className="mt-5">
            Start the quiz
          </ButtonLink>
        </div>

        <LiveStats />
      </Section>

      {/* 4. What the beta adds - an accordion that shows the product, not tells */}
      <Section tone="raised">
        <div className="reveal-static">
          <SectionIntro
            title="What the beta adds"
            lede={
              <>
                Four things changed in this build. Open one to see what it looks like.{" "}
                <Link
                  href="/changelog"
                  className="font-semibold text-cerulean-900 underline decoration-cerulean-300 underline-offset-2 hover:decoration-cerulean-900"
                >
                  Or read the full changelog →
                </Link>
              </>
            }
          />

          {/* Native disclosure, one panel at a time thanks to `name`, so the
              section needs no state at all: the keyboard behaviour, the
              "expanded" announcement and the exclusivity are the browser's, and
              the page can stay a server component. */}
          <div className="mt-6 divide-y divide-rule border-y border-rule">
            {FEATURES.map((feature, index) => {
              const Preview = BETA_PREVIEWS[index];
              return (
                <details
                  key={feature.title}
                  name="beta-features"
                  open={index === 0}
                  className="group"
                >
                  <summary className="flex w-full cursor-pointer list-none items-center gap-3 py-4 text-left [&::-webkit-details-marker]:hidden">
                    <span className="num font-mono text-micro text-ink-muted">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="flex-1 text-body font-bold text-ink transition-colors group-hover:text-accent-deep">
                      {feature.title}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      strokeWidth={2}
                      className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none"
                    />
                  </summary>

                  <div className="grid gap-4 pb-5 pl-7 sm:grid-cols-[1fr_14rem] sm:items-center">
                    <p className="text-body leading-relaxed text-ink-soft">{feature.body}</p>
                    <div className="w-full animate-boot rounded-card border border-rule bg-paper p-2">
                      <Preview />
                    </div>
                  </div>
                </details>
              );
            })}
          </div>

          <p className="mt-6 text-body leading-relaxed text-ink-soft">
            Questions, corrections or calibration arguments are welcome in the{" "}
            <a
              href="https://www.reddit.com/r/TheoCompass"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-cerulean-900 underline decoration-cerulean-300 underline-offset-2 hover:decoration-cerulean-900"
            >
              community
            </a>
            .
          </p>
        </div>
      </Section>

      {/* 5. Roadmap - three milestones here, the eight phases on /roadmap */}
      <RoadmapMilestones />

      {/* 6. Footer - the support link lives here instead of in its own section */}
      <footer className="w-full bg-paper-raised py-10 md:py-12">
        <Container width="article" className="flex flex-col items-center text-center">
          <p className="max-w-[34ch] font-display text-heading italic leading-snug text-ink-soft md:max-w-none">
            &ldquo;He is before all things, and in him all things hold together.&rdquo; &ndash; Colossians 1:17
          </p>

          <nav className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-body">
            <Link href="/roadmap" className="text-ink-soft transition-colors hover:text-ink">
              Full roadmap
            </Link>
            <Link href="/changelog" className="text-ink-soft transition-colors hover:text-ink">
              Changelog
            </Link>
            <a
              href="https://www.reddit.com/r/TheoCompass"
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink-soft transition-colors hover:text-ink"
            >
              Community
            </a>
            <a
              href="https://ko-fi.com/oroq"
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink-soft transition-colors hover:text-punch-ink"
            >
              Support on Ko-fi
            </a>
            <a
              href="mailto:theocompass.project@gmail.com"
              className="text-ink-soft transition-colors hover:text-ink"
            >
              Contact
            </a>
          </nav>

          <p className="mt-6 max-w-md border-t border-rule pt-4 text-meta leading-relaxed text-ink-muted">
            Each month is dozens of hours of research and code. If it has been useful,{" "}
            <a
              href="https://ko-fi.com/oroq"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-rule-strong underline-offset-2 hover:text-ink"
            >
              a coffee
            </a>{" "}
            keeps it moving.
          </p>

          <p className="mt-4 text-meta text-ink-muted">Built for informed decision, not persuasion.</p>
          <p className="mt-1 text-meta text-ink-muted">&copy; 2026 Oroq / TheoCompass Project</p>
        </Container>
      </footer>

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

