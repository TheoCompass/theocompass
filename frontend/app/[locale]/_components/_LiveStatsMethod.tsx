"use client";
import type { QuizStats } from "../../../lib/api";
import { BREAKDOWN_RUNS, formatCount } from "../../../lib/quiz-stats";
import { EARLY_RUNS } from "./_liveStatsModel";
export function UnlockPanel({ total, className }: { total: number; className?: string }) {
  const clamped = Math.min(total, BREAKDOWN_RUNS);
  const pct = Math.round((clamped / BREAKDOWN_RUNS) * 100);
  const remaining = Math.max(0, BREAKDOWN_RUNS - total);
  return (
    <div className={`well p-4 md:p-5 ${className ?? ""}`}>
      <p className="meta">More detail at {BREAKDOWN_RUNS} runs</p>
      <p className="mt-2 text-meta leading-relaxed text-ink-soft">
        {remaining} more run{remaining === 1 ? "" : "s"} unlock family shares, the closest-match
        distribution and the two posture averages. We wait for a sample before describing one.
      </p>
      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-card bg-cerulean-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={BREAKDOWN_RUNS}
        aria-valuenow={clamped}
        aria-label={`Runs until the detailed breakdown unlocks: ${clamped} of ${BREAKDOWN_RUNS}`}
      >
        <div
          className="h-full rounded-card bg-cerulean-600 animate-bar-grow"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5 text-micro text-ink-muted">
        <span className="num">{formatCount(total)}</span> of {BREAKDOWN_RUNS} runs
      </p>
    </div>
  );
}
export function MethodDetails({ stats }: { stats: QuizStats }) {
  const counts: Array<{ label: string; value: number | undefined }> = [
    { label: "Completed runs", value: stats.totalQuizzes },
    { label: "Scored on current data", value: stats.scoreSample },
    { label: "Named matches on current data", value: stats.matchSample },
    { label: "Families on current data", value: stats.distinctFamilies },
  ];
  const available = counts.filter(
    (item): item is { label: string; value: number } => typeof item.value === "number",
  );
  return (
    <details className="mt-6 border-t border-rule pt-3">
      <summary className="text-meta font-semibold text-cerulean-900">
        How these numbers are counted
      </summary>
      <div className="mt-3 space-y-2 text-meta leading-relaxed text-ink-soft">
        {available.length > 0 && (
          <dl className="flex flex-wrap gap-x-5 gap-y-1">
            {available.map((item) => (
              <div key={item.label} className="flex items-baseline gap-1.5">
                <dt className="text-ink-muted">{item.label}</dt>
                <dd className="num font-semibold text-ink">{formatCount(item.value)}</dd>
              </div>
            ))}
          </dl>
        )}
        <ul className="list-disc space-y-1 pl-4">
          <li>
            One row per completed run, anonymous. No email, IP address or user agent is stored,
            and the only free text kept — a report or a comment — is read by a moderator and
            never published.
          </li>
          <li>
            Days are UTC, so &ldquo;last 7 days&rdquo; is today plus the six before it. The tiers
            are the results page&rsquo;s five: 90+, 75&ndash;89, 60&ndash;74, 40&ndash;59 and
            0&ndash;39.
          </li>
          <li>
            Stars rate the quiz, not the top match, and only answers to the current question are
            averaged. The #1 figure counts only readers who compared the match with their own
            church, so its denominator is smaller; the posture figures use runs that answered both
            sliders.
          </li>
          <li>
            Closest-match scores and family shares count only runs on the current data version, so
            a data update starts those two tiles over. Completed runs, daily counts, posture and
            feedback keep their full history.
          </li>
          <li>
            Detailed breakdowns appear at {BREAKDOWN_RUNS} lifetime runs; closeness and family
            shares then wait for {BREAKDOWN_RUNS} runs on the current data. The early-data label
            clears at {EARLY_RUNS}.
          </li>
        </ul>
      </div>
    </details>
  );
}
