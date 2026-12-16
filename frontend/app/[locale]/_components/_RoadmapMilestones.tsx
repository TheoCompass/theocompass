"use client";

import { ArrowRight } from "lucide-react";
import { fetchRoadmap } from "../../../lib/api";
import {
  MILESTONE_STATE_LABEL,
  ROADMAP_MILESTONES,
  milestonePhaseRange,
  type MilestoneState,
  type RoadmapMilestone,
} from "../../../lib/roadmap";
import { Heading, SectionIntro } from "./_Heading";
import { Section } from "./_Section";
import { ButtonLink } from "./_Button";
import { AsyncError, AsyncLoading, SkeletonBlock, useAsyncResource } from "./_AsyncState";

/**
 * The landing page's roadmap: three milestones, not eight phases.
 *
 * It replaced four hand-written "phases" that mapped to nothing in the real
 * plan - one of which promised creedal alignment under "Deep Dive" when the
 * spreadsheet schedules it for launch. The groups now come from
 * `ROADMAP_MILESTONES`, the same constant `/roadmap` groups by, so the two pages
 * cannot disagree again.
 *
 * The bullets are editorial on purpose: the essentials of each milestone, not
 * its task list. The one thing fetched is a count per milestone: a skeleton
 * reserves the space, a failure shows one line with Retry next to the plain
 * roadmap link, and the page never waits on the worker or shows a number it
 * cannot back up. Nothing here claims a future feature
 * is live: the Beta card lists what exists today, which is why multiple choice
 * and in-quiz reporting are among its bullets. They shipped after the card was
 * written, and the "still in the beta" list they sat under was wrong the day it
 * was read - so the list is gone rather than emptied.
 */

const MARKER: Record<MilestoneState, string> = {
  live: "border-sage bg-paper text-sage ring-2 ring-sage/25",
  next: "border-cerulean-600 bg-paper text-cerulean-800",
  later: "border-rule-strong bg-paper text-ink-muted",
};

const PILL: Record<MilestoneState, string> = {
  live: "bg-sage text-paper",
  next: "bg-cerulean-50 text-cerulean-800",
  later: "bg-muted-soft text-ink-muted",
};

const BULLET: Record<MilestoneState, string> = {
  live: "bg-sage/60",
  next: "bg-cerulean-600/60",
  later: "bg-rule-strong",
};

export function RoadmapMilestones() {
  const { status, data, retry } = useAsyncResource(fetchRoadmap);

  /** Per milestone: how many tasks exist, how many started, how many are live. */
  const countsFor = (phases: number[]) => {
    if (!data) return null;
    const tasks = data.phases
      .filter((phase) => phases.includes(phase.index))
      .flatMap((phase) => phase.tasks);
    if (tasks.length === 0) return null;
    let live = 0;
    let started = 0;
    for (const task of tasks) {
      if (task.status === "implemented_live") live += 1;
      if (task.status !== "not_started") started += 1;
    }
    return { tasks: tasks.length, started, live };
  };

  return (
    <Section id="roadmap">
      <SectionIntro
        title="Roadmap"
        lede="Beta first, then the full standard mode, then the deep end. The eight phases behind these three milestones are on the roadmap page, task by task."
      />

        {status === "loading" && (
          <AsyncLoading label="Loading the roadmap" className="mt-6 md:mt-8">
            <ol className="grid gap-3 md:block">
              {ROADMAP_MILESTONES.map((milestone) => (
                <li
                  key={milestone.key}
                  className="rounded-card border border-rule bg-paper-raised p-4 md:border-0 md:bg-transparent md:p-0 md:pb-9 md:last:pb-0"
                >
                  <SkeletonBlock className="h-3 w-24" />
                  <SkeletonBlock className="mt-2 h-5 w-40" />
                  <SkeletonBlock className="mt-2 h-3 w-full max-w-lg" />
                  <SkeletonBlock className="mt-1.5 h-3 w-2/3 max-w-sm" />
                  <SkeletonBlock className="mt-3 h-3 w-28" />
                </li>
              ))}
            </ol>
          </AsyncLoading>
        )}

        {status === "error" && (
          <AsyncError
            className="mt-6"
            message="The roadmap progress is unavailable right now."
            onRetry={retry}
          />
        )}

        {status === "ready" && (
          <ol
            tabIndex={0}
            aria-label="Roadmap milestones — scroll horizontally to see all three"
            className="-mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 focus-visible:rounded-card md:mx-0 md:mt-8 md:block md:overflow-visible md:px-0 md:pb-0"
          >
            {ROADMAP_MILESTONES.map((milestone, index) => (
              <MilestoneItem
                key={milestone.key}
                milestone={milestone}
                index={index}
                counts={countsFor(milestone.phases)}
              />
            ))}
          </ol>
        )}

        <ButtonLink
          href="/roadmap"
          icon={ArrowRight}
          iconPosition="end"
          className="mt-6 w-full md:mt-4 md:w-auto"
        >
          {status === "ready" ? `See all ${data.totals.tasks} tasks` : "See the full roadmap"}
        </ButtonLink>
      </Section>
  );
}

interface MilestoneCounts {
  tasks: number;
  started: number;
  live: number;
}

/** One milestone: number, state, the essentials, and a count when we have one. */
function MilestoneItem({
  milestone,
  index,
  counts,
}: {
  milestone: RoadmapMilestone;
  index: number;
  counts: MilestoneCounts | null;
}) {
  const state = milestone.state;

  return (
    /* Not `.card`: on a phone this is a raised plate, on the rail it is a
       transparent grid row, and `.card` would set the ground `md:` has to take
       back — the utility loses that tie to source order. */
    <li className="reveal-up relative w-[80%] shrink-0 snap-start rounded-card border border-rule bg-paper-raised p-4 md:grid md:w-auto md:grid-cols-[1.75rem_1fr] md:gap-x-5 md:border-0 md:bg-transparent md:p-0 md:pb-9 md:last:pb-0">
      {/* Desktop rail: a numbered marker and a connector that keeps running
          between milestones, so the live stretch is visibly punch and the rest
          is rule. */}
      <div aria-hidden="true" className="hidden md:flex md:flex-col md:items-center">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-meta font-semibold ${MARKER[state]}`}
        >
          {index + 1}
        </span>
        <span className={`mt-1 w-0.5 flex-1 ${state === "live" ? "bg-sage/30" : "bg-rule"}`} />
      </div>

      <div className="md:pt-0.5">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="meta">{milestonePhaseRange(milestone)}</span>
          <span
            className={`meta inline-flex items-center gap-1.5 px-1.5 py-0.5 font-semibold ${PILL[state]}`}
          >
            {state === "live" && (
              <span className="h-1 w-1 animate-pulse-slow rounded-full bg-paper" aria-hidden="true" />
            )}
            {MILESTONE_STATE_LABEL[state]}
          </span>
        </div>

        <Heading level={3}>{milestone.label}</Heading>
        <p className="mt-1.5 text-body leading-relaxed text-ink-soft">{milestone.blurb}</p>

        <ul className="mt-2 space-y-1 text-body text-ink-muted">
          {milestone.highlights.map((highlight) => (
            <li key={highlight} className="flex gap-2">
              <span
                aria-hidden="true"
                className={`mt-[0.45rem] h-1 w-1 shrink-0 rounded-full ${BULLET[state]}`}
              />
              {highlight}
            </li>
          ))}
        </ul>

        {counts && (
          <p className="mt-3 text-meta text-ink-muted">
            {counts.started === 0 ? (
              <>
                <span className="num font-semibold text-ink-soft">{counts.tasks}</span>{" "}
                tasks planned
              </>
            ) : (
              <>
                <span className="num font-semibold text-ink-soft">{counts.started}</span>{" "}
                of <span className="num font-semibold text-ink-soft">{counts.tasks}</span>{" "}
                tasks in progress or built
                {counts.live > 0 && (
                  <>
                    {" · "}
                    <span className="num font-semibold text-ink-soft">{counts.live}</span>{" "}
                    live
                  </>
                )}
              </>
            )}
          </p>
        )}
      </div>
    </li>
  );
}
