"use client";
import { ArrowRight, ChevronLeft, X } from "lucide-react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  CERTAINTY_LABELS,
  CERTAINTY_SHORT,
  QUIZ_CATEGORY_COLORS,
  QUIZ_CATEGORY_COLORS_DEFAULT,
  QUIZ_CATEGORY_LABELS,
  TOLERANCE_DESCRIPTIONS,
  TOLERANCE_LABELS,
  TOLERANCE_SHORT,
} from "../_constants";
import { Button, IconButton } from "../../_components/_Button";
import { Heading } from "../../_components/_Heading";
import { useQuestionFollowUp } from "../_useQuestionFollowUp";
import { AxisSlider } from "./_AxisSlider";
import { ChoiceCard } from "./_ChoiceCard";
import { SILENCE_COPY, SilenceCard } from "./_SilenceCard";
import { QuizHelpButton } from "./_QuizHelp";
import { ReportIssueButton } from "./_ReportIssue";
import { nextRadioFromKey } from "./_radioKeys";
import type { QuizQuestionViewProps } from "./quiz/_quiz-question-types";
export { AxisSlider } from "./_AxisSlider";
export type { QuizQuestionViewProps } from "./quiz/_quiz-question-types";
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
  const { questionHeadingId, convictionPanelRef, followUpStatusRef, showConviction } =
    useQuestionFollowUp(
      currentQuestion.id,
      selectedAnswers.length,
      isSilenceSelected,
      multiSelectEnabled
    );
  const colors =
    QUIZ_CATEGORY_COLORS[currentQuestion.category] || QUIZ_CATEGORY_COLORS_DEFAULT;
  const categoryLabel =
    QUIZ_CATEGORY_LABELS[currentQuestion.category] || currentQuestion.category;
  const progress =
    totalQuestions > 0 ? ((currentQuestionIndex + 1) / totalQuestions) * 100 : 0;
  const canAdvance = selectedAnswers.length > 0 || isSilenceSelected;
  const isLastQuestion = currentQuestionIndex === totalQuestions - 1;
  const selectionAtCap =
    multiSelectEnabled && selectedAnswers.length >= maxSelections;
  const selectedAnswerIndex = displayAnswers.findIndex((answer) =>
    selectedAnswers.includes(answer.id),
  );
  const answerTabStop =
    selectedAnswerIndex >= 0
      ? selectedAnswerIndex
      : noneOfAboveSelected
        ? displayAnswers.length
        : 0;
  const hasPrimaryKeyword = currentQuestion.question
    .toLowerCase()
    .includes("primary");
  const toleranceHint = hasPrimaryKeyword
    ? "How many of the other options are acceptable alternatives to your primary view?"
    : (TOLERANCE_DESCRIPTIONS[tolerance] ?? TOLERANCE_DESCRIPTIONS[0]);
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
      {/* The opt-in lives above the list, where the list begins: it is the one control that changes what the rows are. */}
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

        {/* Its own answer: only this row lights when chosen. */}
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
  const relevanceSection = (
    <div className="mt-12 border-t border-rule pt-6">
      <div
        role="radiogroup"
        aria-label="Question relevance"
        className="flex flex-col gap-2"
        onKeyDown={(event) =>
          handleRadioKeys(event, (index) => {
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
      {/* Mounted outside the keyed block so screen readers announce each new question. */}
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

        {/* ── Nav: after the stance controls (sticky on small screens) ── */}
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
