"use client";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { QuizStats } from "../../../lib/api";
import {
  BREAKDOWN_RUNS,
  collectiveFigures,
  formatCount,
  loadQuizStats,
  MIN_QUIZZES,
  OPEN_COLLECTIVE_RESULTS,
} from "../../../lib/quiz-stats";
import { Heading } from "./_Heading";
import { AsyncError, AsyncLoading, SkeletonBlock, useAsyncResource } from "./_AsyncState";
import { ClosenessTile, PostureTile } from "./_LiveStatsCloseness";
import { MethodDetails, UnlockPanel } from "./_LiveStatsMethod";
import { EARLY_RUNS } from "./_liveStatsModel";
import { FamiliesTile, FeedbackTile, VolumeTile } from "./_LiveStatsTiles";
export function LiveStats() {
  const { status, data, retry } = useAsyncResource(loadQuizStats);
  if (status === "loading") {
    return (
      <AsyncLoading label="Loading collective results" className="mx-auto mt-10 max-w-3xl">
        <div className="card shadow-plate p-5 md:p-7">
          <SkeletonBlock className="h-3 w-28" />
          <SkeletonBlock className="mt-2 h-7 w-3/4 max-w-md" />
          <SkeletonBlock className="mt-2 h-3 w-2/3" />
          <div className="mt-5 grid gap-x-6 gap-y-3 border-t border-rule pt-4 sm:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item}>
                <SkeletonBlock className="h-3 w-24" />
                <SkeletonBlock className="mt-2 h-6 w-16" />
                <SkeletonBlock className="mt-1.5 h-3 w-28" />
              </div>
            ))}
          </div>
          <SkeletonBlock className="mt-5 h-3 w-40" />
          <SkeletonBlock className="mt-3 h-px w-full" />
        </div>
      </AsyncLoading>
    );
  }
  if (status === "error") {
    return (
      <div className="mx-auto mt-10 max-w-3xl">
        <AsyncError message="Collective results are unavailable right now." onRetry={retry} />
      </div>
    );
  }
  return <LiveStatsPanel stats={data} />;
}
export function LiveStatsPanel({ stats }: { stats: QuizStats }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    const fromHash = () => {
      if (window.location.hash === "#collective-results") show();
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    window.addEventListener(OPEN_COLLECTIVE_RESULTS, show);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener(OPEN_COLLECTIVE_RESULTS, show);
    };
  }, []);
  if (stats.totalQuizzes < MIN_QUIZZES) return null;
  const total = stats.totalQuizzes;
  const daily = stats.daily ?? [];
  const histogram = stats.scoreHistogram ?? [];
  const detailed = total >= BREAKDOWN_RUNS;
  const early = total < EARLY_RUNS;
  return (
    <div className="reveal-static mx-auto mt-10 max-w-3xl">
      <section
        id="collective-results"
        aria-labelledby="collective-results-title"
        className="card shadow-plate p-5 md:p-7"
      >
        <header>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="meta text-cerulean-800">Collective results</p>
              <Heading level={2} size="heading" id="collective-results-title" className="mt-1">
                What everyone&rsquo;s answers add up to
              </Heading>
            </div>
            {early && (
              <span
                className="inline-flex items-center gap-1.5 rounded-card border border-rule-strong bg-paper px-2 py-1 meta font-semibold text-ink-muted"
                title={`Detailed breakdowns unlock at ${BREAKDOWN_RUNS} runs; this label clears at ${EARLY_RUNS}.`}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cerulean-600" />
                Early data
              </span>
            )}
          </div>
          <p className="mt-2 text-meta leading-relaxed text-ink-soft">
            Anonymous &middot; updated every few minutes. Every figure is an aggregate from completed
            runs; nothing is tied to a person.
          </p>
        </header>

        <CollectiveSummary stats={stats} />

        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls="collective-results-panel"
          className="group mt-5 flex min-h-[44px] w-full items-center justify-between gap-3 border-t border-rule pt-3 text-left"
        >
          <span className="text-meta font-semibold text-cerulean-900 transition-colors group-hover:text-cerulean-800">
            {open ? "Hide the full breakdown" : "See the full breakdown"}
            {!detailed && (
              <span className="ml-2 font-normal text-ink-muted">
                {formatCount(total)} of {BREAKDOWN_RUNS} runs
              </span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            strokeWidth={2}
            className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-300 motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        <div
          id="collective-results-panel"
          aria-hidden={!open}
          inert={!open}
          className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
            open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          }`}
        >
          <div className="overflow-hidden">
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <VolumeTile
                stats={stats}
                daily={daily}
                className={detailed ? undefined : "md:col-span-2"}
              />
              {detailed && (
                <>
                  <ClosenessTile stats={stats} histogram={histogram} />
                  <FamiliesTile stats={stats} />
                  <PostureTile stats={stats} />
                </>
              )}
              <FeedbackTile stats={stats} className="md:col-span-2" />
              {!detailed && <UnlockPanel total={total} className="md:col-span-2" />}
            </div>

            <MethodDetails stats={stats} />
          </div>
        </div>
      </section>
    </div>
  );
}
function CollectiveSummary({ stats }: { stats: QuizStats }) {
  const items = collectiveFigures(stats);
  const columns =
    items.length >= 3 ? "sm:grid-cols-3" : items.length === 2 ? "sm:grid-cols-2" : "";
  return (
    <dl className={`mt-5 grid gap-x-6 gap-y-3 border-t border-rule pt-4 ${columns}`}>
      {items.map((item) => (
        <div key={item.key} className="flex h-full flex-col">
          <dt className="meta text-cerulean-800">{item.label}</dt>
          <dd className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-1.5">
            <span className="num text-heading font-semibold leading-none text-ink">
              {item.value}
            </span>
            {item.note && <span className="text-meta text-ink-muted">{item.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
