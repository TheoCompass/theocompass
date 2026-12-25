"use client";
import { QuizQuestionView, type QuizQuestionViewProps } from "./_QuizQuestionView";
import { MAX_MULTI_SELECT } from "../_constants";
export type QuizViewProps = Omit<QuizQuestionViewProps, "maxSelections"> & {
  showSaveToast: boolean;
};
export function QuizView({ showSaveToast, ...questionProps }: QuizViewProps) {
  return (
    <>
      {showSaveToast && (
        <div className="pointer-events-none fixed right-4 top-16 z-40 sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-card border border-rule-strong bg-paper-raised px-3 py-1.5 text-meta font-medium text-ink animate-scale-in-out"
          >
            <svg className="h-3.5 w-3.5 text-tier-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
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
