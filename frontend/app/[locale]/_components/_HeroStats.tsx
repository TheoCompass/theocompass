"use client";
import { useEffect, useState } from "react";
import type { QuizStats } from "../../../lib/api";
import {
  collectiveFigures,
  loadQuizStats,
  MIN_QUIZZES,
  openCollectiveResults,
} from "../../../lib/quiz-stats";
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
export function HeroStats({
  tone = "default",
  align = "center",
}: {
  tone?: keyof typeof TONE;
  align?: "center" | "start";
}) {
  const [stats, setStats] = useState<QuizStats | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadQuizStats()
      .then((next) => {
        if (!cancelled) setStats(next);
      })
      .catch(() => {
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const figures = stats && stats.totalQuizzes >= MIN_QUIZZES ? collectiveFigures(stats) : [];
  const t = TONE[tone];
  const alignment = align === "start" ? "justify-start text-left" : "justify-center text-center";
  return (
    <div className={`mt-4 flex min-h-9 w-full items-center sm:min-h-5 ${alignment}`}>
      {figures.length > 0 && (
        <a
          href="#collective-results"
          onClick={openCollectiveResults}
          className={`flex animate-fade-in-up flex-wrap items-baseline gap-x-2 gap-y-1 ${alignment}`}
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
