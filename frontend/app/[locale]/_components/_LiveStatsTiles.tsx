"use client";
import type { QuizStats } from "../../../lib/api";
import { FALLBACK_GROUP_BASE } from "../../../lib/palette";
import {
  BREAKDOWN_RUNS,
  MIN_FEEDBACK,
  MIN_JUDGED,
  comparedCount,
  formatCount,
  formatScore,
  hasCurrentFamilyShares,
  hasFeedbackFigures,
  topOneMatch,
} from "../../../lib/quiz-stats";
import { formatDay } from "../../../lib/roadmap";
import { FAMILY_COLORS } from "../../../lib/taxonomy";
import { Heading } from "./_Heading";
import { share, shortDay } from "./_liveStatsModel";
export function VolumeTile({
  stats,
  daily,
  className,
}: {
  stats: QuizStats;
  daily: Array<{ date: string; count: number }>;
  className?: string;
}) {
  const since = formatDay(stats.trackingSince);
  const max = Math.max(1, ...daily.map((day) => day.count));
  const first = daily[0];
  const last = daily[daily.length - 1];
  return (
    <article className={`well flex h-full flex-col p-4 md:p-5 ${className ?? ""}`}>
      <Heading level={3} size="label">Runs recorded</Heading>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="num text-heading font-semibold leading-none text-ink">
          {formatCount(stats.totalQuizzes)}
        </span>
        {since && <span className="text-meta text-ink-muted">since {since}</span>}
      </p>

      {daily.length > 0 && (
        <figure className="mt-4">
          <figcaption className="sr-only">
            Runs recorded on each of the last {daily.length} UTC calendar days.
          </figcaption>
          <div
            role="img"
            aria-label={`Runs per day over the last ${daily.length} UTC days: ${daily
              .map((day) => `${shortDay(day.date)} ${day.count}`)
              .join(", ")}`}
            className="flex h-16 items-end gap-1"
          >
            {daily.map((day, index) => {
              const isToday = index === daily.length - 1;
              const height =
                day.count === 0 ? "2px" : `${Math.max(6, Math.round((day.count / max) * 100))}%`;
              const color =
                day.count === 0 ? "bg-rule-strong" : isToday ? "bg-cerulean-900" : "bg-cerulean-500";
              return (
                <div
                  key={day.date}
                  className="flex h-full flex-1 items-end"
                  title={`${shortDay(day.date)}: ${formatCount(day.count)} run${day.count === 1 ? "" : "s"}`}
                >
                  <div aria-hidden="true" className={`w-full ${color}`} style={{ height }} />
                </div>
              );
            })}
          </div>
          {first && last && (
            <div className="mt-1 flex justify-between text-micro text-ink-muted">
              <span>{shortDay(first.date)}</span>
              <span>{shortDay(last.date)}</span>
            </div>
          )}
        </figure>
      )}

      <p className="mt-auto pt-3 text-meta leading-relaxed text-ink-soft">
        <span className="num font-semibold text-ink">{formatCount(stats.last7Days)}</span> in the
        last 7 days &middot;{" "}
        <span className="num font-semibold text-ink">{formatCount(stats.today)}</span> today
      </p>
    </article>
  );
}
export function FamiliesTile({ stats }: { stats: QuizStats }) {
  const enoughSample = hasCurrentFamilyShares(stats);
  const families = enoughSample ? stats.topFamilies ?? [] : [];
  const sample = stats.familySample ?? 0;
  const hasSample = enoughSample && sample > 0;
  const topTotal = families.reduce((sum, family) => sum + family.count, 0);
  const other = hasSample ? Math.max(0, sample - topTotal) : 0;
  const rows = [
    ...families.map((family) => ({
      name: family.name,
      count: family.count,
      color: FAMILY_COLORS[family.name] ?? FALLBACK_GROUP_BASE,
    })),
    ...(other > 0
      ? [{ name: "Other families", count: other, color: FALLBACK_GROUP_BASE }]
      : []),
  ];
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <article className="well flex h-full flex-col p-4 md:p-5">
      <Heading level={3} size="label">Where results land</Heading>
      <p className="mt-1 text-meta text-ink-muted">Share by tradition family</p>

      {!enoughSample ? (
        <p className="mt-4 text-meta text-ink-soft">Family shares are updating.</p>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-meta text-ink-soft">Family shares are updating.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.map((row) => (
            <li key={row.name}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-meta font-medium text-ink" title={row.name}>
                  {row.name}
                </span>
                <span className="num shrink-0 text-meta font-semibold text-ink">
                  {hasSample ? share(row.count, sample) : "—"}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-card bg-cerulean-100">
                  <div
                    aria-hidden="true"
                    className="h-full rounded-card animate-bar-grow"
                    style={{
                      width: `${
                        hasSample
                          ? Math.max(1, Math.round((row.count / sample) * 1000) / 10)
                          : Math.round((row.count / max) * 100)
                      }%`,
                      backgroundColor: row.color,
                    }}
                  />
                </div>
                <span className="num w-10 shrink-0 text-right text-micro text-ink-muted">
                  {formatCount(row.count)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-auto pt-3 text-micro leading-relaxed text-ink-muted">
        {!enoughSample ? (
          <>
            <span className="num font-semibold text-ink">{formatCount(sample)}</span> of{" "}
            {BREAKDOWN_RUNS} runs with a family on the current data.
          </>
        ) : hasSample ? (
          <>
            Share of {formatCount(sample)} runs with a family
            {typeof stats.distinctFamilies === "number"
              ? ` · ${formatCount(stats.distinctFamilies)} families`
              : ""}
          </>
        ) : (
          "Share data is updating."
        )}
      </p>
    </article>
  );
}
export function FeedbackTile({ stats, className }: { stats: QuizStats; className?: string }) {
  const feedback = stats.feedback;
  if (!feedback || !hasFeedbackFigures(feedback)) return null;
  const total = feedback.total;
  const hasRatings = total >= MIN_FEEDBACK;
  const topOne = topOneMatch(feedback);
  const compared = comparedCount(feedback);
  const histogram = feedback.ratingHistogram ?? [];
  const hasHistogram = hasRatings && histogram.length === 5;
  const max = Math.max(1, ...histogram);
  return (
    <article className={`well flex h-full flex-col p-4 md:p-5 ${className ?? ""}`}>
      <Heading level={3} size="label">What readers said</Heading>
      <p className="mt-1 text-meta text-ink-muted">Quiz experience, 1 to 5</p>

      <div className={`mt-3 grid gap-x-6 gap-y-4${hasHistogram ? " md:grid-cols-2" : ""}`}>
        <div>
          {hasRatings ? (
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="num text-heading font-semibold leading-none text-ink">
                {feedback.averageRating === null ? "—" : formatScore(feedback.averageRating)}
              </span>
              <span className="text-meta text-ink-muted">
                out of 5, from <span className="num">{formatCount(total)}</span> rating
                {total === 1 ? "" : "s"}
              </span>
            </p>
          ) : (
            <p className="text-meta leading-relaxed text-ink-soft">
              Experience ratings are still building. The star question changed, so only answers to
              the new one are averaged here.
            </p>
          )}
        </div>

        {hasHistogram && (
          <ul className="space-y-1" aria-label="Quiz experience ratings by star">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = histogram[star - 1] ?? 0;
              return (
                <li key={star} className="flex items-center gap-2">
                  <span className="num w-5 shrink-0 text-right text-micro text-ink-muted">
                    {star}★
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-card bg-cerulean-100">
                    <div
                      aria-hidden="true"
                      className="h-full rounded-card bg-cerulean-600"
                      style={{
                        width: `${Math.max(count === 0 ? 0 : 2, Math.round((count / max) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="num w-8 shrink-0 text-right text-micro text-ink-muted">
                    {share(count, total)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="mt-auto pt-3 text-micro leading-relaxed text-ink-muted">
        {topOne ? (
          <>
            {topOne.percent}% of {formatCount(topOne.judged)} readers who compared said the #1
            match is exactly where they are
            {topOne.closePercent > 0 ? `; another ${topOne.closePercent}% called it close` : ""}.
            {" "}
          </>
        ) : compared > 0 ? (
          <>
            The exactly-right share appears once {MIN_JUDGED} readers have compared the match with
            their own church; {formatCount(compared)} so far.{" "}
          </>
        ) : (
          <>Nobody has compared their top match with their own church yet.{" "}</>
        )}
        Comments are read by a moderator and counted, never quoted.
      </p>
    </article>
  );
}
