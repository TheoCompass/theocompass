"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { Heading } from "../../_components/_Heading";
import { Button } from "../../_components/_Button";
import {
  CERTAINTY_LABELS,
  CERTAINTY_SHORT,
  MAX_MULTI_SELECT,
  TOLERANCE_LABELS,
  TOLERANCE_SHORT,
  TOLERANCE_DESCRIPTIONS,
} from "../_constants";
import { ChoiceCard } from "./_ChoiceCard";
import { SILENCE_COPY, SilenceCard } from "./_SilenceCard";
import { AxisSlider } from "./_QuizQuestionView";

export interface InstructionsViewProps {
  isLoading: boolean;
  error: string | null;
  canStart: boolean;
  onStartQuiz: () => void;
  onRetry: () => void;
}

/**
 * The tutorial's sample question, copied verbatim from GOD_01.
 *
 * The reader is about to operate the real controls: a picture of a radio card
 * teaches nothing about the Context disclosure. Three of the ten real answers
 * keep the demo compact without inventing placeholder copy.
 */
const TUTORIAL_SAMPLE = {
  question: "Which statement best describes your understanding of the Godhead?",
  options: [
    {
      id: "GOD_01_A01",
      text: "One God existing as three distinct, co-equal persons",
      desc: "God is one being in three co-equal, co-eternal, and consubstantial persons: Father, Son, and Holy Spirit.",
    },
    {
      id: "GOD_01_A02",
      text: "One God who plays three different roles or modes",
      desc: "God is one person who has manifested in three different modes or roles: Father, Son, and Holy Spirit.",
    },
    {
      id: "GOD_01_A03",
      text: "Two divine persons (Father & Son); the Spirit is power",
      desc: "The Godhead consists of two co-eternal persons, the Father and the Son, while the Holy Spirit is God's power or influence.",
    },
  ],
} as const;


/** How to take the quiz: a short walkthrough with a live sample question. */
export function InstructionsView({
  isLoading,
  error,
  canStart,
  onStartQuiz,
  onRetry,
}: InstructionsViewProps) {
  // The walkthrough demo is the view's own state. Its sample options are fixed
  // data in `steps`, while `tutorialChoice` is separate from the multi-select
  // demo so step 1 and step 2 cannot edit each other's demo.
  const [tutorialStep, setTutorialStep] = useState(0);
  const errorRef = useRef<HTMLDivElement | null>(null);

  // A failed questions fetch lands at the bottom of the walkthrough. Move focus
  // to the message (also role="alert") so it is announced and Try Again is the
  // next thing a keyboard user reaches.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const [tutorialChoice, setTutorialChoice] = useState<string | null>(null);
  const [tutorialMultiSelect, setTutorialMultiSelect] = useState(false);
  const [tutorialMultiChoices, setTutorialMultiChoices] = useState<string[]>([]);
  const [tutorialInfoOpen, setTutorialInfoOpen] = useState<string | null>(null);
  const [tutorialCertainty, setTutorialCertainty] = useState(2);
  const [tutorialTolerance, setTutorialTolerance] = useState(2);
  const [tutorialSilence, setTutorialSilence] = useState<
    "none" | "apathetic" | "hostile" | null
  >(null);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);

    const toggleTutorialSilence = (next: "none" | "apathetic" | "hostile") => {
      setTutorialSilence((current) => (current === next ? null : next));
    };
    /**
     * The same three rules as `handleToggleAnswer`: a pick replaces the old one
     * with the mode off, accumulates up to the cap with it on, and clicking a
     * chosen card un-chooses it.
     */
    const toggleTutorialMultiChoice = (answerId: string) => {
      setTutorialMultiChoices((current) => {
        if (!tutorialMultiSelect) return [answerId];
        if (current.includes(answerId)) {
          return current.filter((id) => id !== answerId);
        }
        if (current.length >= MAX_MULTI_SELECT) return current;
        return [...current, answerId];
      });
    };
    const disableTutorialMultiSelect = () => {
      setTutorialMultiSelect(false);
      setTutorialMultiChoices((current) => current.slice(0, 1));
    };
    const goToTutorialStep = (next: number) => {
      setShowSkipConfirm(false);
      setTutorialStep(next);
    };

    const steps = [
      {
        title: "Choose an answer",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              Pick the answer closest to what you hold.{" "}
              <strong className="font-semibold text-ink">Context</strong> opens a
              definition without selecting it.
            </p>
            <div className="well mt-4 p-4">
              <p className="meta">Sample from the quiz</p>
              <p className="mt-2 text-body font-semibold text-ink">
                {TUTORIAL_SAMPLE.question}
              </p>
              <div
                role="radiogroup"
                aria-label="Sample answers"
                className="mt-4 flex flex-col gap-2"
              >
                {TUTORIAL_SAMPLE.options.map((option) => (
                  <ChoiceCard
                    key={option.id}
                    title={option.text}
                    selected={tutorialChoice === option.id}
                    onSelect={() =>
                      setTutorialChoice((current) =>
                        current === option.id ? null : option.id,
                      )
                    }
                    info={option.desc}
                    infoOpen={tutorialInfoOpen === option.id}
                    onToggleInfo={() =>
                      setTutorialInfoOpen((current) =>
                        current === option.id ? null : option.id,
                      )
                    }
                    stackInfoOnMobile
                  />
                ))}
              </div>
              <p
                role="status"
                aria-live="polite"
                className="mt-3 text-body leading-snug text-ink-muted"
              >
                {tutorialChoice
                  ? "Selected. Context can open and close without changing that."
                  : "Try a card and its Context link."}
              </p>
            </div>
          </div>
        ),
      },
      {
        title: "Hold more than one",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              One answer scores sharpest. If more than one fits, press{" "}
              <strong className="font-semibold text-ink">Hold more than one?</strong>{" "}
              and pick up to {MAX_MULTI_SELECT}. It lasts for this question only.
            </p>
            <div className="well mt-4 p-4">
              <p className="meta">Sample from the quiz</p>
              <p className="mt-2 text-body font-semibold text-ink">
                {TUTORIAL_SAMPLE.question}
              </p>
              {/* Where the real screen puts it: above the list, so the demo
                  teaches the position as well as the control. */}
              <div className="mt-3 flex min-h-10 flex-wrap items-center justify-between gap-2">
                {tutorialMultiSelect ? (
                  <>
                    <p className="meta num" aria-live="polite">
                      {tutorialMultiChoices.length} / {MAX_MULTI_SELECT} selected
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={disableTutorialMultiSelect}
                    >
                      Back to one
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="ml-auto"
                    onClick={() => setTutorialMultiSelect(true)}
                  >
                    Hold more than one?
                  </Button>
                )}
              </div>
              <div
                role={tutorialMultiSelect ? "group" : "radiogroup"}
                aria-label="Sample answers"
                className="mt-2 flex flex-col gap-2"
              >
                {TUTORIAL_SAMPLE.options.map((option) => {
                  const isChosen = tutorialMultiChoices.includes(option.id);
                  return (
                    <ChoiceCard
                      key={option.id}
                      title={option.text}
                      mode={tutorialMultiSelect ? "multi" : "single"}
                      selected={isChosen}
                      disabled={
                        tutorialMultiSelect &&
                        !isChosen &&
                        tutorialMultiChoices.length >= MAX_MULTI_SELECT
                      }
                      onSelect={() => toggleTutorialMultiChoice(option.id)}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        ),
      },
      {
        title: "Say how you hold it",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              After you choose an answer, two sliders appear. Both have sensible
              defaults, so you can continue without moving them. These are live
              — drag them.
            </p>
            <div className="well mt-4 p-4">
              <AxisSlider
                legend="How sure are you?"
                labels={CERTAINTY_LABELS}
                shortLabels={CERTAINTY_SHORT}
                value={tutorialCertainty}
                onChange={setTutorialCertainty}
              />
              <div className="rule my-6" />
              <AxisSlider
                legend="How many views are acceptable?"
                labels={TOLERANCE_LABELS}
                shortLabels={TOLERANCE_SHORT}
                value={tutorialTolerance}
                onChange={setTutorialTolerance}
                hint={TOLERANCE_DESCRIPTIONS[tutorialTolerance]}
              />
            </div>
          </div>
        ),
      },
      {
        title: "If nothing fits",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              Three ways to say the question doesn&rsquo;t fit.{" "}
              <strong className="font-semibold text-ink">None of the above</strong>{" "}
              is the last row of the answer list; the two cards below it handle
              the question itself rather than the options.
            </p>
            <div className="mt-4 flex flex-col gap-3">
              <div>
                <p className="meta mb-2">In the answer list</p>
                <div role="radiogroup" aria-label="None of the above">
                  <ChoiceCard
                    title="None of the above"
                    selected={tutorialSilence === "none"}
                    quiet={tutorialSilence !== null}
                    onSelect={() => toggleTutorialSilence("none")}
                    className="hover:-translate-y-px motion-reduce:hover:translate-y-0"
                  />
                </div>
              </div>
              <div>
                <p className="meta mb-2">Below the list</p>
                <div
                  role="radiogroup"
                  aria-label="Question relevance"
                  className="flex flex-col gap-2"
                >
                  <SilenceCard
                    title={SILENCE_COPY.apathetic.title}
                    description={SILENCE_COPY.apathetic.description}
                    selected={tutorialSilence === "apathetic"}
                    tone="apathetic"
                    quiet={tutorialSilence !== null}
                    onSelect={() => toggleTutorialSilence("apathetic")}
                  />
                  <SilenceCard
                    title={SILENCE_COPY.hostile.title}
                    description={SILENCE_COPY.hostile.description}
                    selected={tutorialSilence === "hostile"}
                    tone="hostile"
                    quiet={tutorialSilence !== null}
                    onSelect={() => toggleTutorialSilence("hostile")}
                  />
                </div>
              </div>
            </div>
          </div>
        ),
      },
    ];

    const totalSteps = steps.length;
    const isLastStep = tutorialStep === totalSteps - 1;

  return (
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-[56rem] flex-grow flex-col px-4 py-6 md:px-8 md:py-10 animate-fade-in"
        >
          <div className="card shadow-plate px-4 py-6 sm:px-8 sm:py-8">
            <Heading level={1} size="heading" className="text-ink">
              How to take the quiz
            </Heading>
            <p className="mt-3 max-w-[60ch] text-body leading-relaxed text-ink-soft">
              TheoCompass measures not just <em className="not-italic font-semibold">what</em> you believe, but{" "}
              <em className="not-italic font-semibold">how</em> you hold it.
            </p>
            
            {/* Progress, not navigation: the walkthrough is short enough to
                step through, and jumping past the demo would defeat it. */}
            <div
              className="mt-5 flex items-center gap-1.5"
              aria-hidden="true"
            >
              {Array.from({ length: totalSteps }).map((_, i) => (
                <span
                  key={i}
                  className={`h-[3px] transition-all ${
                    i === tutorialStep ? "w-6 bg-accent" : "w-3 bg-rule-strong"
                  }`}
                />
              ))}
            </div>
            
            <div
              key={tutorialStep}
              className="well mt-4 min-h-40 animate-fade-in-up p-4"
            >
              <div className="mb-3 flex items-center gap-2">
                <span className="num flex h-6 min-w-6 items-center justify-center rounded-card bg-accent px-1 text-meta font-semibold text-white">
                  {tutorialStep + 1}
                </span>
                <Heading level={2} size="sub">
                  {steps[tutorialStep].title}
                </Heading>
              </div>
              {steps[tutorialStep].content}
            </div>

            <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              {tutorialStep > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={ChevronLeft}
                  className="justify-self-start"
                  onClick={() => goToTutorialStep(tutorialStep - 1)}
                >
                  Back
                </Button>
              ) : (
                <span aria-hidden="true" />
              )}
              <span className="meta num justify-self-center">
                Step {tutorialStep + 1} of {totalSteps}
              </span>
              {!isLastStep ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={ArrowRight}
                  iconPosition="end"
                  className="justify-self-end"
                  onClick={() => goToTutorialStep(tutorialStep + 1)}
                >
                  Next
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  icon={ArrowRight}
                  iconPosition="end"
                  className="justify-self-end"
                  onClick={onStartQuiz}
                  disabled={!canStart}
                  loading={isLoading}
                >
                  Start quiz
                </Button>
              )}
            </div>

            {/* The only early exit. It confirms in place rather than opening a
                dialog on top of a screen that is already a walkthrough. */}
            {!isLastStep && (
              <div className="mt-3">
                {showSkipConfirm ? (
                  <div className="well p-3">
                    <p className="text-body font-semibold text-ink">
                      Skip the walkthrough and start with the questions?
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowSkipConfirm(false)}
                      >
                        Keep reading
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={onStartQuiz}
                        disabled={!canStart}
                      >
                        Start quiz
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSkipConfirm(true)}
                  >
                    Skip tutorial
                  </Button>
                )}
              </div>
            )}

            {error && (
              <div
                ref={errorRef}
                role="alert"
                tabIndex={-1}
                className="mt-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-card border border-punch-300 bg-punch-soft p-4 text-body text-punch-ink focus:outline-none"
              >
                <span className="min-w-0 flex-1">{error}</span>
                <Button
                  variant="ghost"
                  tone="danger"
                  size="sm"
                  onClick={() => {
                    // Retry starts the fetch again; the confirmation panel
                    // closes exactly as it did when the controller owned it.
                    setShowSkipConfirm(false);
                    onRetry();
                  }}
                >
                  Try Again
                </Button>
              </div>
            )}
          </div>
        </main>
  );
}
