"use client";

import { useEffect, useState } from "react";
import type { QuizStats } from "../../../lib/api";
import {
  collectiveFigures,
  loadQuizStats,
  MIN_QUIZZES,
  openCollectiveResults,
} from "../../../lib/quiz-stats";

/**
 * The collective results, in one line between the intro and the two buttons.
 *
 * The panel further down the page is thorough and quietly placed: a reader who
 * never scrolls reads the pitch and leaves without ever learning that other
 * people have already taken the quiz. This strip is the same payload stated once,
 * where the decision to take the quiz is actually made -- three figures, with the
 * line itself as the link to the counting behind them.
 *
 * The link is silent. It used to end with "See how that's counted", which below
 * `sm` was already `sr-only` so the three figures would stay on one line, and on
 * a wide screen was the only non-numeric piece of a strip whose job is the
 * numbers. The words stay in the tree for the accessible name -- a link is
 * announced with what it does, not with the figures it happens to enclose -- and
 * the click is unchanged: the hash scrolls to the panel and
 * `openCollectiveResults()` reopens it if the reader had collapsed it.
 *
 * It quotes `collectiveFigures()`, which is where the gates live, so the strip
 * cannot show a number the panel is still withholding: no median before
 * BREAKDOWN_RUNS, no star average before MIN_FEEDBACK ratings. The denominators
 * ("since ...", "over ... scored runs") stay in the panel's summary row -- here
 * the labels are shortened to keep the line intact.
 *
 * Nothing is rendered below MIN_QUIZZES or when the request fails, but the slot
 * keeps its height either way: the buttons below must not be pushed down by a
 * fetch that lands after the reader has started aiming at them.
 */
/** Navy grounds invert the strip: paper figures, cerulean labels, a light rule. */
const TONE = {
  default: {
    figure: "text-ink",
    label: "text-ink-muted",
    rule: "text-rule-strong",
  },
  inverse: {
    figure: "text-paper",
    label: "text-cerulean-200",
    rule: "text-cerulean-300/40",
  },
} as const;

export function HeroStats({ tone = "default" }: { tone?: keyof typeof TONE }) {
  const [stats, setStats] = useState<QuizStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadQuizStats()
      .then((next) => {
        if (!cancelled) setStats(next);
      })
      .catch(() => {
        // The panel below already handles a failure by staying closed. A silent
        // strip says the same thing without a second error message on a hero.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const figures = stats && stats.totalQuizzes >= MIN_QUIZZES ? collectiveFigures(stats) : [];
  const t = TONE[tone];

  return (
    <div className="mt-4 flex min-h-9 w-full items-center justify-center sm:min-h-5">
      {figures.length > 0 && (
        <a
          href="#collective-results"
          onClick={openCollectiveResults}
          className="flex animate-fade-in-up flex-wrap items-baseline justify-center gap-x-2 gap-y-1"
          style={{ animationFillMode: "both" }}
        >
          {figures.map((figure, index) => (
            <span key={figure.key} className="inline-flex items-baseline gap-1.5">
              {index > 0 && (
                <span aria-hidden="true" className={`mr-0.5 ${t.rule}`}>
                  ·
                </span>
              )}
              <span className={`num text-body font-semibold ${t.figure}`}>
                {figure.value}
              </span>
              <span className={`text-meta ${t.label}`}>{figure.short}</span>
            </span>
          ))}
          <span className="sr-only">See how that&rsquo;s counted</span>
        </a>
      )}
    </div>
  );
}
