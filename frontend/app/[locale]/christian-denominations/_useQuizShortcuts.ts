"use client";
import { useEffect } from "react";
import { isAnyDialogOpen } from "../_components/_Dialog";
import type { Question } from "./_types";
import type {
  QuizView,
  QuizDraft,
} from "./_quiz-state";
interface QuizShortcutsOptions {
  currentView: QuizView;
  displayAnswers: Question["answers"];
  draft: QuizDraft;
  onToggleAnswer: (answerId: string) => void;
  onNext: () => void;
  onNoneOfTheAbove: () => void;
}
export function useQuizShortcuts({
  currentView,
  displayAnswers,
  draft,
  onToggleAnswer,
  onNext,
  onNoneOfTheAbove,
}: QuizShortcutsOptions): void {
  const {
    selectedAnswers,
    isSilenceSelected,
    silenceType,
    silenceSource,
    certainty,
    tolerance,
    multiSelectEnabled,
  } = draft;
  useEffect(() => {
    if (currentView !== "quiz") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (isAnyDialogOpen()) return;
      if (
        e.key === "Enter" &&
        e.target instanceof HTMLElement &&
        e.target.closest("button, a, [role='button']")
      ) {
        return;
      }
      const numKey = parseInt(e.key);
      if (numKey >= 1 && numKey <= displayAnswers.length) {
        e.preventDefault();
        onToggleAnswer(displayAnswers[numKey - 1].id);
        return;
      }
      if (e.key === "Enter" && (selectedAnswers.length > 0 || isSilenceSelected)) {
        e.preventDefault();
        onNext();
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        onNoneOfTheAbove();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentView,
    displayAnswers,
    selectedAnswers,
    isSilenceSelected,
    silenceType,
    silenceSource,
    certainty,
    tolerance,
    multiSelectEnabled,
    onNext,
    onNoneOfTheAbove,
    onToggleAnswer,
  ]);
}
