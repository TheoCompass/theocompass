"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { Heading } from "../../_components/_Heading";
import { Button } from "../../_components/_Button";
import { MAX_MULTI_SELECT } from "../_constants";
import { buildInstructionSteps, type TutorialSilence } from "./_instructions-steps";
export interface InstructionsViewProps {
  isLoading: boolean;
  error: string | null;
  canStart: boolean;
  onStartQuiz: () => void;
  onRetry: () => void;
}
export function InstructionsView({
  isLoading,
  error,
  canStart,
  onStartQuiz,
  onRetry,
}: InstructionsViewProps) {
  const [tutorialStep, setTutorialStep] = useState(0);
  const errorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const [tutorialChoice, setTutorialChoice] = useState<string | null>(null);
  const [tutorialMultiSelect, setTutorialMultiSelect] = useState(false);
  const [tutorialMultiChoices, setTutorialMultiChoices] = useState<string[]>([]);
  const [tutorialInfoOpen, setTutorialInfoOpen] = useState<string | null>(null);
  const [tutorialCertainty, setTutorialCertainty] = useState(2);
  const [tutorialTolerance, setTutorialTolerance] = useState(2);
  const [tutorialSilence, setTutorialSilence] = useState<TutorialSilence>(null);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);
  const toggleTutorialSilence = (next: "none" | "apathetic" | "hostile") => {
    setTutorialSilence((current) => (current === next ? null : next));
  };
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
  const steps = buildInstructionSteps({
    choice: tutorialChoice,
    setChoice: setTutorialChoice,
    multiSelect: tutorialMultiSelect,
    setMultiSelect: setTutorialMultiSelect,
    multiChoices: tutorialMultiChoices,
    toggleMultiChoice: toggleTutorialMultiChoice,
    disableMultiSelect: disableTutorialMultiSelect,
    infoOpen: tutorialInfoOpen,
    setInfoOpen: setTutorialInfoOpen,
    certainty: tutorialCertainty,
    setCertainty: setTutorialCertainty,
    tolerance: tutorialTolerance,
    setTolerance: setTutorialTolerance,
    silence: tutorialSilence,
    toggleSilence: toggleTutorialSilence,
  });
  const totalSteps = steps.length;
  const isLastStep = tutorialStep === totalSteps - 1;
  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-[64rem] flex-grow flex-col px-5 py-8 animate-fade-in md:px-8 md:py-12"
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:items-start lg:gap-12">
        <header className="editorial-head lg:sticky lg:top-24">
          <Heading level={1} size="heading" className="text-balance text-ink">
            How to take the quiz
          </Heading>
          <p className="mt-3 max-w-[60ch] text-body leading-relaxed text-ink-soft">
            TheoCompass measures not just{" "}
            <em className="not-italic font-semibold text-ink">what</em> you believe, but{" "}
            <em className="not-italic font-semibold text-ink">how</em> you hold it.
          </p>

          {/* Progress, not navigation: jumping past the demo would defeat it. */}
          <div className="mt-7 flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <span
                key={i}
                className={`h-[3px] rounded-full transition-all duration-300 ${
                  i === tutorialStep ? "w-8 bg-accent" : "w-4 bg-rule-strong"
                }`}
              />
            ))}
          </div>
          <p className="meta num mt-3">
            Step {tutorialStep + 1} of {totalSteps}
          </p>
        </header>

        <div className="min-w-0">
          <div
            key={tutorialStep}
            className="editorial-panel min-h-40 animate-fade-in-up p-4 sm:p-6"
          >
            <div className="mb-4 flex items-center gap-3 border-b border-rule pb-4">
              <span className="num flex h-7 min-w-7 items-center justify-center rounded-card bg-ink px-1 text-meta font-semibold text-paper">
                {String(tutorialStep + 1).padStart(2, "0")}
              </span>
              <Heading level={2} size="sub" className="text-ink">
                {steps[tutorialStep].title}
              </Heading>
            </div>
            {steps[tutorialStep].content}
          </div>

          <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            {tutorialStep > 0 ? (
              <Button
                variant="ghost"
                icon={ChevronLeft}
                className="justify-self-start"
                onClick={() => goToTutorialStep(tutorialStep - 1)}
              >
                Back
              </Button>
            ) : (
              <span aria-hidden="true" />
            )}
            <span aria-hidden="true" />
            {!isLastStep ? (
              <Button
                variant="primary"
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

          {/* The only early exit; it confirms in place rather than opening a dialog. */}
          {!isLastStep && (
            <div className="mt-3 border-t border-rule pt-3">
              {showSkipConfirm ? (
                <div className="p-1">
                  <p className="text-body font-semibold text-ink">
                    Skip the walkthrough and start with the questions?
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="ghost"
                      onClick={() => setShowSkipConfirm(false)}
                    >
                      Keep reading
                    </Button>
                    <Button
                      variant="primary"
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
                onClick={() => {
                  setShowSkipConfirm(false);
                  onRetry();
                }}
              >
                Try Again
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
