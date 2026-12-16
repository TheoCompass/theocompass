"use client";

import { ArrowRight, ChevronLeft, X } from "lucide-react";
import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { Question, Answer } from "../_types";
import {
  QUIZ_CATEGORY_COLORS,
  QUIZ_CATEGORY_COLORS_DEFAULT,
  QUIZ_CATEGORY_LABELS,
  CERTAINTY_LABELS,
  CERTAINTY_SHORT,
  TOLERANCE_LABELS,
  TOLERANCE_SHORT,
  TOLERANCE_DESCRIPTIONS,
} from "../_constants";
import { Button, IconButton } from "../../_components/_Button";
import { Heading } from "../../_components/_Heading";
import { ChoiceCard } from "./_ChoiceCard";
import { SILENCE_COPY, SilenceCard } from "./_SilenceCard";
import { QuizHelpButton } from "./_QuizHelp";
import { ReportIssueButton } from "./_ReportIssue";
import { nextRadioFromKey } from "./_radioKeys";

/**
 * A stepped slider with a painted track, tick marks and a live readout.
 *
 * Restored from the previous design at the user's request: dragging along a
 * scale reads as "more or less" far faster than picking from a list of buttons.
 * The native input stays on top (z-10) so keyboard, screen readers and touch
 * all keep working; the track underneath is purely cosmetic.
 *
 * Only the two endpoints are printed. Five labels under a 19rem rail turn into
 * a second row of small type to read before the slider itself; the live value
 * above the track already names the current step.
 */
export function AxisSlider({
  legend,
  labels,
  shortLabels,
  value,
  onChange,
  hint,
  disabled = false,
}: {
  legend: string;
  labels: string[];
  shortLabels: string[];
  value: number;
  onChange: (value: number) => void;
  hint?: string;
  /** The tutorial shows the control without letting it be changed. */
  disabled?: boolean;
}) {
  const id = `axis-${legend.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
  const max = labels.length - 1;
  const pct = max > 0 ? (value / max) * 100 : 0;
  const valueLabel = labels[value] ?? labels[0];
  const displayValue = shortLabels[value] ?? valueLabel;
  const firstShort = shortLabels[0] ?? labels[0];
  const lastShort = shortLabels[shortLabels.length - 1] ?? labels[labels.length - 1];
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <label htmlFor={id} className="text-body font-medium text-ink">
          {legend}
        </label>
        <span className="num whitespace-nowrap text-body text-ink-soft">
          {displayValue}
        </span>
      </div>

      <div className="relative mt-4 h-12">
        {/* track: a `.groove`, so the fill reads as riding inside it */}
        <div className="groove pointer-events-none absolute inset-x-2.5 top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent-soft" />
        {/* fill */}
        <div className="pointer-events-none absolute inset-x-2.5 top-1/2 h-1 -translate-y-1/2">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-150 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
        {/* step ticks */}
        <div className="pointer-events-none absolute inset-x-2.5 top-1/2 flex -translate-y-1/2 justify-between">
          {labels.map((_, index) => (
            <span
              key={index}
              className={`h-2.5 w-0.5 rounded-full transition-colors ${
                index <= value ? "bg-paper" : "bg-rule-strong"
              }`}
            />
          ))}
        </div>

        <input
          id={id}
          type="range"
          min={0}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          aria-valuetext={valueLabel}
          aria-describedby={hintId}
          onChange={(event) => onChange(Number(event.target.value))}
          className="range-thumb absolute inset-0 z-10 h-12 w-full cursor-pointer appearance-none bg-transparent
            [&::-webkit-slider-runnable-track]:h-12 [&::-webkit-slider-runnable-track]:bg-transparent
            [&::-webkit-slider-thumb]:mt-[14px] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-paper
            [&::-webkit-slider-thumb]:bg-accent-deep
            [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110
            [&::-moz-range-track]:h-12 [&::-moz-range-track]:bg-transparent
            [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full
            [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-paper
            [&::-moz-range-thumb]:bg-accent-deep"
        />
      </div>

      <div className="mt-2 flex justify-between gap-4">
        <span className="meta">{firstShort}</span>
        <span className="meta text-right">{lastShort}</span>
      </div>

      {hint && (
        <p id={hintId} className="mt-2 text-body leading-snug text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export interface QuizQuestionViewProps {
  currentQuestion: Question;
  currentQuestionIndex: number;
  totalQuestions: number;
  /** Quiz length; shown in the report dialog so a flag carries its screen. */
  mode: "quick" | "standard" | "deep";
  displayAnswers: Answer[];
  /** Every option currently affirmed on this question, in click order. */
  selectedAnswers: string[];
  expandedInfo: string | null;
  isSilenceSelected: boolean;
  /**
   * The two fallback cards are separate answers, not two labels on one control.
   * "None of the above" keeps its own state in the answer list.
   */
  apatheticSelected: boolean;
  hostileSelected: boolean;
  certainty: number;
  tolerance: number;
  showCategoryTransition: boolean;
  transitionCategoryName: string;
  /**
   * Multi-select is opt-in, per question, and off by default: the list has to
   * read as single choices unless the reader deliberately asks otherwise.
   */
  multiSelectEnabled: boolean;
  /** Hard cap on ticks while multi-select is on (`MAX_MULTI_SELECT`). */
  maxSelections: number;
  /**
   * "None of the above" and the fallback cards share one calculation but are
   * three different answers on screen, so each needs its own lit state.
   */
  noneOfAboveSelected: boolean;
  onToggleAnswer: (answerId: string) => void;
  onToggleInfo: (answerId: string) => void;
  /** The neutral fallback: the question is outside the reader's beliefs. */
  onSelectApathetic: () => void;
  /** The red fallback: the reader rejects the question's premise. */
  onSelectHostile: () => void;
  /** The last row of the answer list: "none of these states my position". */
  onSelectNone: () => void;
  /** Opens the disclaimer dialog that turns multi-select on for this question. */
  onOpenMultiSelectMode: () => void;
  /** Back to one answer; the controller collapses the set to a single pick. */
  onDisableMultiSelect: () => void;
  onSetCertainty: (val: number) => void;
  onSetTolerance: (val: number) => void;
  onNext: () => void;
  onBack: () => void;
  onDismissCategoryTransition: () => void;
}

export function QuizQuestionView({
  currentQuestion,
  currentQuestionIndex,
  totalQuestions,
  mode,
  displayAnswers,
  selectedAnswers,
  expandedInfo,
  isSilenceSelected,
  apatheticSelected,
  hostileSelected,
  certainty,
  tolerance,
  showCategoryTransition,
  transitionCategoryName,
  multiSelectEnabled,
  maxSelections,
  noneOfAboveSelected,
  onToggleAnswer,
  onToggleInfo,
  onSelectApathetic,
  onSelectHostile,
  onSelectNone,
  onOpenMultiSelectMode,
  onDisableMultiSelect,
  onSetCertainty,
  onSetTolerance,
  onNext,
  onBack,
  onDismissCategoryTransition,
}: QuizQuestionViewProps) {
  const questionHeadingId = useId();
  /* Next and Back swap the whole question under a reader who was focused on the
     button. Move keyboard focus to the new question and let the live region
     below announce "Question N of M"; the first question is not stolen from
     whatever the reader arrived from. */
  const previousQuestionId = useRef(currentQuestion.id);
  const convictionPanelRef = useRef<HTMLElement>(null);
  const followUpScrolledFor = useRef<string | null>(null);
  const followUpStatusRef = useRef<HTMLParagraphElement>(null);
  const lastQuestionId = useRef(currentQuestion.id);
  const lastShowConviction = useRef(
    selectedAnswers.length > 0 && !isSilenceSelected
  );
  useEffect(() => {
    if (previousQuestionId.current === currentQuestion.id) return;
    previousQuestionId.current = currentQuestion.id;
    if (followUpStatusRef.current) followUpStatusRef.current.textContent = "";
    document.getElementById(questionHeadingId)?.focus({ preventScroll: true });
  }, [currentQuestion.id, questionHeadingId]);
  /* The fade over the answer list is not state in this component: `quiet` arrives
     with the selection (`isSilenceSelected` from the controller) and leaves when
     the reader answers again or presses the same door twice. Nothing here watches
     the pointer. An earlier version receded the list to 40% on hover before any
     click — dimming the rows the reader was still reading, to preview a fade they
     had not asked for — and the preview was worth less than the list it hid. */
  const colors =
    QUIZ_CATEGORY_COLORS[currentQuestion.category] || QUIZ_CATEGORY_COLORS_DEFAULT;
  const categoryLabel =
    QUIZ_CATEGORY_LABELS[currentQuestion.category] || currentQuestion.category;

  const progress =
    totalQuestions > 0 ? ((currentQuestionIndex + 1) / totalQuestions) * 100 : 0;
  const canAdvance = selectedAnswers.length > 0 || isSilenceSelected;
  const isLastQuestion = currentQuestionIndex === totalQuestions - 1;
  const showConviction = selectedAnswers.length > 0 && !isSilenceSelected;
   /* On phones the follow-up sliders sit below the whole option list. Without a
     nudge a reader can press Next having never seen them, silently accepting
     "Pretty sure" and "1 or a few". When a fresh answer reveals the panel on a
     narrow screen, bring it into view once and move focus to it so assistive
     tech announces it too. Returning to an already-answered question or going
     Back must not jump past the question. Multi-select waits: the reader is
     still ticking choices and can reach the same panel through the sticky
     "Rate certainty" link. */
  useEffect(() => {
    const questionChanged = lastQuestionId.current !== currentQuestion.id;
    const wasAnswered = lastShowConviction.current;
    lastQuestionId.current = currentQuestion.id;
    lastShowConviction.current = showConviction;
    if (questionChanged) {
      followUpScrolledFor.current = null;
      return;
    }
    if (wasAnswered || !showConviction || multiSelectEnabled) return;
    if (followUpScrolledFor.current === currentQuestion.id) return;
    if (window.matchMedia("(min-width: 64rem)").matches) return;
    const panel = convictionPanelRef.current;
    if (!panel) return;
    followUpScrolledFor.current = currentQuestion.id;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
    panel.focus({ preventScroll: true });
    if (followUpStatusRef.current) {
      followUpStatusRef.current.textContent =
        "Follow-up questions are now available. How sure are you? How many views are acceptable?";
    }
  }, [showConviction, multiSelectEnabled, currentQuestion.id]);
  // A fallback is a complete answer, but it stays where it is. The chosen card
  // carries the state and everything that could have been chosen instead is
  // faded (`quiet`) — the list recedes to 80% and keeps its hues, so one control
  // reading as "this question is set aside" beats four equally loud ones.
  // Nothing is disabled and no "clear" button is printed: pressing any row is
  // how the reader comes back, and pressing the chosen door again releases it.
  // "None of the above" stays in the list because it is an answer there.
  // At the cap the remaining rows stop being offers. The controller refuses a
  // fourth tick as well; this is the visible half of the same rule.
  const selectionAtCap =
    multiSelectEnabled && selectedAnswers.length >= maxSelections;
  const selectedAnswerIndex = displayAnswers.findIndex((answer) =>
    selectedAnswers.includes(answer.id),
  );
  // One roving tab stop for the whole single-choice group, including the
  // "None of the above" card: the chosen answer, else that fallback when it is
  // chosen, else the first answer. Without this, choosing "None of the above"
  // left both it and answer 0 in the tab order.
  const answerTabStop =
    selectedAnswerIndex >= 0
      ? selectedAnswerIndex
      : noneOfAboveSelected
        ? displayAnswers.length
        : 0;
  // Some questions offer a "primary" position; there the tolerance slider asks
  // how many alternatives are acceptable around it. Elsewhere it explains the
  // current level. Both are the old, concrete wording, not the axis name.
  const hasPrimaryKeyword = currentQuestion.question
    .toLowerCase()
    .includes("primary");
  const toleranceHint = hasPrimaryKeyword
    ? "How many of the other options are acceptable alternatives to your primary view?"
    : (TOLERANCE_DESCRIPTIONS[tolerance] ?? TOLERANCE_DESCRIPTIONS[0]);

  /**
   * Arrow keys move through a radio group and select as they go, matching the
   * native control. Enter is left alone: on a focused button it belongs to that
   * button, not to the quiz's global "continue" shortcut.
   */
  const handleRadioKeys = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    onMove: (index: number) => void,
  ) => {
    const target = nextRadioFromKey(event);
    if (!target) return;
    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    );
    const next = radios.indexOf(target);
    if (next < 0) return;
    onMove(next);
    target.focus();
  };

  const answersSection = (
    <div className="mt-8">
      {/* The opt-in lives above the list, where the list begins: it is the one
          control that changes what the rows are, so it cannot sit below them,
          and it must not disappear behind a fallback either — a reader who
          pressed "this doesn't apply" and changed their mind should still find
          it without hunting. Secondary weight: a bordered control anyone can
          see and press, not a link, and not a second primary competing with
          Next. Turning it on swaps it for the running count plus "Back to one". */}
      <div className="mb-3 flex min-h-10 flex-wrap items-center justify-between gap-2">
        {multiSelectEnabled ? (
          <>
            <p className="meta num" aria-live="polite">
              {selectedAnswers.length} / {maxSelections} selected
            </p>
            <Button variant="ghost" size="sm" onClick={onDisableMultiSelect}>
              Back to one
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            onClick={onOpenMultiSelectMode}
          >
            Hold more than one?
          </Button>
        )}
      </div>

      <div
        role={multiSelectEnabled ? "group" : "radiogroup"}
        aria-labelledby={questionHeadingId}
        className="flex flex-col gap-2"
        onKeyDown={
          multiSelectEnabled
            ? undefined
            : (event) =>
                handleRadioKeys(event, (index) => {
                  if (index < displayAnswers.length) {
                    onToggleAnswer(displayAnswers[index].id);
                  } else {
                    onSelectNone();
                  }
                })
        }
      >
        {displayAnswers.map((ans, index) => {
          const isSelected = selectedAnswers.includes(ans.id);
          // At the cap an unticked row is no longer an offer; the controller
          // would refuse it anyway, so it must not look live.
          const isBlocked = selectionAtCap && !isSelected;

          return (
            <ChoiceCard
              key={ans.id}
              title={ans.text}
              selected={isSelected}
              onSelect={() => onToggleAnswer(ans.id)}
              mode={multiSelectEnabled ? "multi" : "single"}
              disabled={isBlocked}
              info={ans.desc}
              infoOpen={expandedInfo === ans.id}
              onToggleInfo={() => onToggleInfo(ans.id)}
              quiet={isSilenceSelected}
              tabIndex={
                multiSelectEnabled
                  ? undefined
                  : index === answerTabStop
                    ? 0
                    : -1
              }
            />
          );
        })}

        {/* Its own answer, not a footnote: it reads as the last entry of the
            list, and only this row lights when it is chosen. Which calculation
            it feeds is a developer detail, not something to explain here.
            It is the third of the no-answer controls, so it carries the same
            1px hover lift as the two doors below. */}
        <ChoiceCard
          className="mt-2 hover:-translate-y-px motion-reduce:hover:translate-y-0"
          title="None of the above"
          selected={noneOfAboveSelected}
          onSelect={onSelectNone}
          mode={multiSelectEnabled ? "multi" : "single"}
          settle
          quiet={isSilenceSelected}
          tabIndex={
            multiSelectEnabled
              ? undefined
              : answerTabStop === displayAnswers.length
                ? 0
                : -1
          }
        />
      </div>

      {selectionAtCap && (
        <p className="mt-2 text-body leading-snug text-ink-muted">
          {maxSelections} is the limit — untick one to choose another.
        </p>
      )}
    </div>
  );

  /* Both fallbacks live here, not inside the answer list: they answer a
     different question ("does this apply?") and carry different scoring
     consequences. The red card is the one that says the premise itself is
     being rejected. This section always stays below the list; selecting a
     fallback changes the card state, not the page order, and the list above is
     faded rather than hidden — it is how the reader comes back, so no separate
     "clear" control sits under the cards. */
  const relevanceSection = (
    <div className="mt-12 border-t border-rule pt-6">
      <div
        role="radiogroup"
        aria-label="Question relevance"
        className="flex flex-col gap-2"
        onKeyDown={(event) =>
          handleRadioKeys(event, (index) => {
            // `onSelect*` toggles, because clicking the selected card clears
            // it. Arrow/Home/End must not do that.
            if (index === 0 && !apatheticSelected) onSelectApathetic();
            if (index === 1 && !hostileSelected) onSelectHostile();
          })
        }
      >
        <SilenceCard
          title={SILENCE_COPY.apathetic.title}
          description={SILENCE_COPY.apathetic.description}
          selected={apatheticSelected}
          tone="apathetic"
          quiet={isSilenceSelected}
          onSelect={onSelectApathetic}
        />
        <SilenceCard
          title={SILENCE_COPY.hostile.title}
          description={SILENCE_COPY.hostile.description}
          selected={hostileSelected}
          tone="hostile"
          quiet={isSilenceSelected}
          onSelect={onSelectHostile}
        />
      </div>
    </div>
  );

  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-[64rem] flex-grow flex-col px-5 py-8 md:px-8 md:py-12 lg:px-10"
    >
      {/* Announced when the question changes; the visual progress rule above
          is not a live region, so this stays mounted outside the keyed block. */}
      <p className="sr-only" role="status" aria-live="polite">
        Question {currentQuestionIndex + 1} of {totalQuestions}
      </p>

      {/* ── Progress: one thin rule, not 30 dots ──────────────────────── */}
      <div className="flex items-center gap-4">
        <div className="h-[2px] flex-1 bg-rule" role="presentation">
          <div
            className="h-full bg-ink transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(progress, 2)}%` }}
          />
        </div>
        <span className="flex shrink-0 items-baseline gap-1 text-body text-ink-muted">
          <span>Question</span>
          <span className="num font-medium text-ink">{currentQuestionIndex + 1}</span>
          <span>of {totalQuestions}</span>
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between gap-4 border-b border-rule pb-4">
        <span className="meta flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${colors.dot}`}
          />
          <span className="sm:truncate">{categoryLabel}</span>
        </span>
        {/* Two quiet icons, not a second paragraph: help and the question flag. */}
        <div className="flex shrink-0 items-center gap-1">
          <QuizHelpButton />
          <ReportIssueButton
            question={currentQuestion}
            selectedAnswerIds={selectedAnswers}
            mode={mode}
            questionIndex={currentQuestionIndex}
          />
        </div>
      </div>

      <div
        key={currentQuestion.id}
        className="flex flex-grow flex-col animate-fade-in"
      >
        {/* Section-change banner */}
        {showCategoryTransition && (
          <div
            className={`mt-4 flex items-center justify-between gap-4 overflow-hidden rounded-card border border-rule border-l-4 p-4 ${colors.border} ${colors.bg}`}
          >
            <div className="min-w-0">
              <p className="meta">New section</p>
              <p className="mt-2 flex items-center gap-2 text-body font-medium text-ink">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${colors.dot}`}
                />
                <span className="truncate">{transitionCategoryName}</span>
              </p>
            </div>
            <IconButton
              label="Dismiss section notice"
              icon={X}
              size="sm"
              onClick={onDismissCategoryTransition}
            />
          </div>
        )}

        <div className="mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-8">
          {/* ── Question + answers ─────────────────────────────────── */}
          <div className="min-w-0">
            <Heading
              level={1}
              size="heading"
              id={questionHeadingId}
              tabIndex={-1}
              className="text-pretty text-ink"
            >
              {currentQuestion.question}
            </Heading>
            {!showConviction && !isSilenceSelected && (
              <p className="mt-2 text-body leading-snug text-ink-muted lg:hidden">
                Pick an answer, then rate how sure you are below.
              </p>
            )}

            {answersSection}
            {relevanceSection}
          </div>

          {/* ── Conviction rail (desktop sticky / mobile inline) ─────── */}
          {showConviction && (
            <aside
              id="conviction-panel"
              ref={convictionPanelRef}
              tabIndex={-1}
              aria-label="Follow-up questions about your answer"
              className="mt-12 scroll-mt-24 lg:mt-0 lg:sticky lg:top-24"
            >
              <div className="card p-4 animate-fade-in sm:p-6">
                <AxisSlider
                  legend="How sure are you?"
                  labels={CERTAINTY_LABELS}
                  shortLabels={CERTAINTY_SHORT}
                  value={certainty}
                  onChange={onSetCertainty}
                />

                <div className="rule my-8" />

                <AxisSlider
                  legend="How many views are acceptable?"
                  labels={TOLERANCE_LABELS}
                  shortLabels={TOLERANCE_SHORT}
                  value={tolerance}
                  onChange={onSetTolerance}
                  hint={toleranceHint}
                />
              </div>
            </aside>
          )}
        </div>
        <p ref={followUpStatusRef} role="status" className="sr-only" />

        {/* ── Nav: after the stance controls ──────────────────────────
            Sticky on small screens so Next is always reachable without a long
            scroll. The sliders still sit above it in the reading order, and
            after a first answer the left slot links down to them so the reader
            knows there is a follow-up before choosing Next. */}
        <div className="sticky bottom-0 z-20 -mx-5 mt-12 flex items-center justify-between gap-4 border-t border-rule bg-paper/95 px-5 py-3 backdrop-blur-sm md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
          {currentQuestionIndex > 0 ? (
            <div className="flex min-w-0 items-center gap-3">
              <Button variant="ghost" icon={ChevronLeft} onClick={onBack}>
                Back
              </Button>
              {showConviction && (
                <a
                  href="#conviction-panel"
                  className="text-control font-medium text-accent-deep underline decoration-accent underline-offset-2 lg:hidden"
                >
                  Rate certainty
                </a>
              )}
            </div>
          ) : showConviction ? (
            <a
              href="#conviction-panel"
              className="text-control font-medium text-accent-deep underline decoration-accent underline-offset-2 lg:hidden"
            >
              Rate your certainty
            </a>
          ) : (
            <span aria-hidden="true" />
          )}

          <Button
            variant="primary"
            icon={ArrowRight}
            iconPosition="end"
            onClick={onNext}
            disabled={!canAdvance}
          >
            {isLastQuestion ? "See results" : "Next"}
          </Button>
        </div>
      </div>
    </main>
  );
}
