"use client";

import { ArrowLeft, Check, ChevronLeft, ChevronRight, Minus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Question, UserResponse } from "../_types";
import {
  CERTAINTY_SHORT,
  QUIZ_CATEGORY_COLORS,
  QUIZ_CATEGORY_COLORS_DEFAULT,
  QUIZ_CATEGORY_LABELS,
  TOLERANCE_SHORT,
} from "../_constants";
import { Button, IconButton, cx } from "../../_components/_Button";
import { Heading } from "../../_components/_Heading";
import { SILENCE_COPY } from "./_SilenceCard";

interface ReviewViewProps {
  questions: Question[];
  answers: Record<string, UserResponse>;
  onBackToResults: () => void;
}

/**
 * A read-only record of the answers behind the results.
 *
 * "Review answers" used to reopen the live quiz: the same editable controls,
 * no review banner and no way back to the results except walking all 30
 * questions or restarting. This view changes nothing, exposes its purpose in
 * the heading, offers a numbered jump list and keeps one persistent way back.
 */
export function ReviewView({ questions, answers, onBackToResults }: ReviewViewProps) {
  const [index, setIndex] = useState(0);
  const total = questions.length;
  const safeIndex = total > 0 ? Math.min(index, total - 1) : 0;
  const question = questions[safeIndex];
  const headingId = useId();
  const previousIndex = useRef<number | null>(null);

  // When the reader moves between questions, put focus on the new question
  // heading so keyboard and screen-reader users know the content changed.
  useEffect(() => {
    if (previousIndex.current === null) {
      previousIndex.current = safeIndex;
      return;
    }
    if (previousIndex.current === safeIndex) return;
    previousIndex.current = safeIndex;
    document.getElementById(headingId)?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [safeIndex, headingId]);

  if (!question) {
    return (
      <main id="main-content" className="mx-auto w-full max-w-[54rem] flex-grow px-5 py-10 md:px-8">
        <Heading level={1} size="heading">Reviewing your answers</Heading>
        <p className="mt-3 text-body text-ink-soft">
          The questions for this result could not be loaded.
        </p>
        <div className="mt-6">
          <Button variant="secondary" icon={ArrowLeft} onClick={onBackToResults}>
            Back to results
          </Button>
        </div>
      </main>
    );
  }

  const saved = answers[question.id];
  const selectedIds = saved && !saved.isSilence
    ? saved.answerIds && saved.answerIds.length > 0
      ? saved.answerIds
      : saved.answerId && saved.answerId !== "skipped"
        ? [saved.answerId]
        : []
    : [];
  const colors = QUIZ_CATEGORY_COLORS[question.category] ?? QUIZ_CATEGORY_COLORS_DEFAULT;
  const categoryLabel = QUIZ_CATEGORY_LABELS[question.category] ?? question.category;
  const silence = saved?.isSilence
    ? saved.silenceSource === "answer-none"
      ? { title: "None of the above", description: "None of the options states your position." }
      : SILENCE_COPY[saved.silenceType ?? "apathetic"]
    : null;
  const certaintyLabel =
    saved && !saved.isSilence ? CERTAINTY_SHORT[saved.certainty] ?? null : null;
  const toleranceLabel =
    saved && !saved.isSilence ? TOLERANCE_SHORT[saved.tolerance] ?? null : null;

  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-[54rem] flex-grow flex-col px-5 py-8 md:px-8 md:py-12 lg:px-10"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="meta">Read-only review</p>
          <Heading level={1} size="display" className="mt-1">
            Reviewing your answers
          </Heading>
        </div>
        <p className="text-control text-ink-soft">Your results are saved.</p>
      </div>
      <p className="mt-3 max-w-[46rem] text-body leading-relaxed text-ink-soft">
        A read-only record of what you answered. Nothing on this page changes your
        results; go back at any time.
      </p>

      <nav aria-label="Jump to a question" className="mt-6 rounded-card border border-rule bg-paper-raised p-4 shadow-plate">
        <p className="meta">Jump to a question</p>
        <ol className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-10">
          {questions.map((q, i) => {
            const answer = answers[q.id];
            const answered = Boolean(answer);
            const current = i === safeIndex;
            return (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Question ${i + 1}${answered ? "" : ", not answered"}${current ? ", current" : ""}`}
                  aria-current={current ? "step" : undefined}
                  className={cx(
                    "num flex h-[44px] w-full items-center justify-center rounded-card border text-control font-medium press",
                    current
                      ? "border-accent bg-accent text-white"
                      : answered
                        ? "border-rule-strong bg-paper text-ink hover:border-accent hover:text-accent-deep"
                        : "border-rule bg-paper text-ink-muted hover:border-rule-strong",
                  )}
                >
                  {i + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-10 flex items-center gap-3">
        <span className="meta num">
          Question {safeIndex + 1} of {total}
        </span>
        <span aria-hidden="true" className="h-px flex-1 bg-rule" />
      </div>

      <section aria-labelledby={headingId} className="mt-5 flex-grow">
        <p className="flex items-center gap-2">
          <span aria-hidden="true" className={cx("inline-block h-2 w-2 shrink-0 rounded-full", colors.dot)} />
          <span className="meta">{categoryLabel}</span>
        </p>
        <Heading
          level={2}
          size="heading"
          id={headingId}
          tabIndex={-1}
          className="mt-3 text-pretty text-ink focus:outline-none"
        >
          {question.question}
        </Heading>

        {!saved ? (
          <p className="mt-6 rounded-card border border-rule bg-paper-raised p-4 text-body text-ink-soft">
            This question is not in the saved answer record.
          </p>
        ) : silence ? (
          <div className="mt-6 rounded-card border border-accent bg-accent-soft p-4">
            <div className="flex items-start gap-4">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-white"
              >
                {saved.silenceType === "hostile" ? <X className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
              </span>
              <div>
                <p className="text-control font-medium text-ink">{silence.title}</p>
                <p className="mt-1 text-body text-ink-soft">{silence.description}</p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-4 text-body text-ink-soft">
              {selectedIds.length > 1 ? "You chose more than one answer:" : "You chose:"}
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {question.answers.map((answer) => {
                const selected = selectedIds.includes(answer.id);
                return (
                  <li
                    key={answer.id}
                    className={cx(
                      "rounded-card border p-4",
                      selected
                        ? "border-accent bg-accent-soft"
                        : "border-rule bg-paper-raised",
                    )}
                  >
                    <div className="flex items-start gap-4">
                      <span
                        aria-hidden="true"
                        className={cx(
                          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                          selected
                            ? "border-accent bg-accent text-white"
                            : "border-rule-strong bg-paper",
                        )}
                      >
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <p className={cx("text-body", selected ? "font-medium text-ink" : "text-ink-soft")}>
                          {answer.text}
                          {selected && <span className="sr-only"> — your answer</span>}
                        </p>
                        {selected && answer.desc && (
                          <p className="mt-2 text-control leading-relaxed text-ink-soft">{answer.desc}</p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {(certaintyLabel || toleranceLabel) && (
              <dl className="mt-6 grid gap-3 sm:grid-cols-2">
                {certaintyLabel && (
                  <div className="rounded-card border border-rule bg-paper-raised px-4 py-3">
                    <dt className="meta">How sure are you?</dt>
                    <dd className="mt-1 text-control font-medium text-ink">{certaintyLabel}</dd>
                  </div>
                )}
                {toleranceLabel && (
                  <div className="rounded-card border border-rule bg-paper-raised px-4 py-3">
                    <dt className="meta">How many views are acceptable?</dt>
                    <dd className="mt-1 text-control font-medium text-ink">{toleranceLabel}</dd>
                  </div>
                )}
              </dl>
            )}
          </>
        )}
      </section>

      <div className="sticky bottom-0 z-20 -mx-5 mt-12 flex items-center justify-between gap-3 border-t border-rule bg-paper/95 px-5 py-3 backdrop-blur-sm md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
        <Button variant="secondary" icon={ArrowLeft} onClick={onBackToResults} className="min-w-0">
          Back to results
        </Button>
        <div className="flex items-center gap-1">
          <IconButton
            label="Previous question"
            icon={ChevronLeft}
            variant="secondary"
            disabled={safeIndex === 0}
            onClick={() => setIndex((i) => Math.max(0, Math.min(i, total - 1) - 1))}
          />
          <IconButton
            label="Next question"
            icon={ChevronRight}
            variant="secondary"
            disabled={safeIndex === total - 1}
            onClick={() => setIndex((i) => Math.min(total - 1, Math.max(i, 0) + 1))}
          />
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        Question {safeIndex + 1} of {total}
      </p>
    </main>
  );
}
