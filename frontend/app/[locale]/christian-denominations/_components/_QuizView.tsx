"use client";

import { QuizQuestionView, type QuizQuestionViewProps } from "./_QuizQuestionView";
import { MAX_MULTI_SELECT } from "../_constants";

export type QuizViewProps = Omit<QuizQuestionViewProps, "maxSelections"> & {
  /** Whether the transient "Progress saved" pill is visible. */
  showSaveToast: boolean;
};

/** The question screen: one question, its answer controls, and the save toast. */
export function QuizView({ showSaveToast, ...questionProps }: QuizViewProps) {
  return (
    <>
      {showSaveToast && (
        <div className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 pointer-events-none">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-card border border-rule-strong bg-paper-raised px-3 py-1.5 text-meta font-medium text-ink animate-scale-in-out"
          >
            <svg className="h-3.5 w-3.5 text-sage" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Progress saved
          </div>
        </div>
      )}

      <QuizQuestionView {...questionProps} maxSelections={MAX_MULTI_SELECT} />
    </>
  );
}
