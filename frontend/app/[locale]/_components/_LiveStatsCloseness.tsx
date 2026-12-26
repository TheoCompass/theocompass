"use client";
import type { QuizStats } from "../../../lib/api";
import {
  BREAKDOWN_RUNS,
  formatCount,
  formatScore,
  hasCurrentCloseness,
} from "../../../lib/quiz-stats";
import { Heading } from "./_Heading";
import { share, tierCountsFrom } from "./_liveStatsModel";
export function ClosenessTile({ stats, histogram }: { stats: QuizStats; histogram: number[] }) {
  const sample = stats.scoreSample ?? 0;
  const enoughSample = hasCurrentCloseness(stats);
  const median =
    enoughSample && typeof stats.medianTopMatch === "number" ? stats.medianTopMatch : null;
  const mean = enoughSample && typeof stats.avgTopMatch === "number" ? stats.avgTopMatch : null;
  const headline = median ?? mean;
  const hasDistribution =
    enoughSample && histogram.length === 20 && histogram.some((count) => count > 0);
  const tierCounts = hasDistribution ? tierCountsFrom(histogram) : [];
  const matchSample = stats.matchSample ?? 0;
  const topMatch =
    enoughSample && matchSample >= BREAKDOWN_RUNS ? stats.topMatches?.[0] : undefined;
  return (
    <article className="well flex h-full flex-col p-4 md:p-5">
      <Heading level={3} size="label">How close</Heading>

      {!enoughSample ? (
        <>
          <p className="mt-4 text-meta text-ink-soft">Closest-match scores are updating.</p>
          <p className="mt-auto pt-3 text-micro leading-relaxed text-ink-muted">
            <span className="num font-semibold text-ink">{formatCount(sample)}</span> of{" "}
            {BREAKDOWN_RUNS} scored runs on the current data.
          </p>
        </>
      ) : (
        <>
          {headline === null ? (
            <p className="mt-4 text-meta text-ink-soft">Closest-match scores are updating.</p>
          ) : (
            <>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
                <span className="num text-heading font-semibold leading-none text-ink">
                  {formatScore(headline)}
                  <span className="text-body font-normal text-ink-muted">%</span>
                </span>
                <span className="text-meta text-ink-soft">
                  {median !== null ? "median closest match" : "average closest match"}
                </span>
              </p>
              {median !== null && mean !== null && (
                <p className="mt-1 text-meta text-ink-muted">
                  Mean <span className="num text-ink-soft">{formatScore(mean)}%</span>
                  {sample > 0 ? ` over ${formatCount(sample)} scored runs` : ""}
                </p>
              )}
            </>
          )}

          {hasDistribution ? (
            <>
              <div
                role="img"
                aria-label={`Closest-match tiers: ${tierCounts
                  .map((tier) => `${tier.label} ${share(tier.count, sample)}`)
                  .join(", ")}`}
                className="mt-4 flex h-2.5 w-full overflow-hidden rounded-card bg-cerulean-100 animate-bar-grow"
              >
                {tierCounts.map((tier) =>
                  tier.count > 0 ? (
                    <span
                      key={tier.label}
                      style={{
                        width: `${(tier.count / sample) * 100}%`,
                        backgroundColor: tier.hex,
                      }}
                    />
                  ) : null,
                )}
              </div>
              <ul className="mt-3 space-y-1">
                {tierCounts.map((tier) => (
                  <li key={tier.label} className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: tier.hex }}
                    />
                    <span className="min-w-0 flex-1 truncate text-meta text-ink-soft">
                      {tier.label} <span className="text-ink-muted">{tier.range}</span>
                    </span>
                    <span className="num w-9 text-right text-meta font-semibold text-ink">
                      {share(tier.count, sample)}
                    </span>
                    <span className="num w-10 text-right text-micro text-ink-muted">
                      {formatCount(tier.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-meta text-ink-muted">Score distribution is updating.</p>
          )}

          {topMatch && (
            <p className="mt-auto border-t border-rule pt-2 text-meta leading-relaxed text-ink-soft">
              Most often closest to{" "}
              <span className="font-semibold text-ink">{topMatch.name}</span>
              {matchSample > 0 && (
                <span className="whitespace-nowrap text-ink-muted">
                  {" "}
                  &middot; {share(topMatch.count, matchSample)} of {formatCount(matchSample)} named
                  matches
                </span>
              )}
            </p>
          )}
        </>
      )}
    </article>
  );
}
export function Gauge({
  label,
  value,
  left,
  right,
}: {
  label: string;
  value: number | null;
  left: string;
  right: string;
}) {
  const clamped = value === null ? null : Math.min(100, Math.max(0, value));
  const marker = clamped === null ? 50 : Math.min(98, Math.max(2, clamped));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="meta">{label}</p>
        <p className="num text-body font-semibold text-ink">
          {clamped === null ? "—" : Math.round(clamped)}
          <span className="text-meta font-normal text-ink-muted">/100</span>
        </p>
      </div>
      <div
        className="relative mt-2 h-1.5 rounded-card bg-cerulean-100"
        role="img"
        aria-label={
          clamped === null
            ? `${label} is updating.`
            : `${label}: ${Math.round(clamped)} of 100. 0 is ${left}, 100 is ${right}.`
        }
      >
        {clamped !== null && (
          <span
            aria-hidden="true"
            className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-paper-raised bg-cerulean-900"
            style={{ left: `${marker}%` }}
          />
        )}
      </div>
      <div className="mt-1 flex justify-between text-micro text-ink-muted">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}
export function PostureTile({ stats }: { stats: QuizStats }) {
  const posture = stats.posture;
  const tolerance = typeof posture?.tolerance === "number" ? posture.tolerance : null;
  const certainty = typeof posture?.certainty === "number" ? posture.certainty : null;
  const sample = posture?.sample ?? 0;
  const hasAny = tolerance !== null || certainty !== null;
  return (
    <article className="well flex h-full flex-col p-4 md:p-5">
      <Heading level={3} size="label">How people answered</Heading>
      <p className="mt-1 text-meta text-ink-muted">Average posture across all answers</p>

      {hasAny ? (
        <div className="mt-3 space-y-4">
          <Gauge label="Tolerance" value={tolerance} left="Dogmatic" right="Accepting" />
          <Gauge label="Certainty" value={certainty} left="Unsure" right="Certain" />
        </div>
      ) : (
        <p className="mt-4 text-meta text-ink-soft">Posture averages are updating.</p>
      )}

      {sample > 0 && (
        <p className="mt-auto pt-3 text-micro leading-relaxed text-ink-muted">
          Averaged over {formatCount(sample)} runs that answered both sliders.
        </p>
      )}
    </article>
  );
}
