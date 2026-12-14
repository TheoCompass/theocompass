"use client";

import { useEffect, useRef, type Dispatch } from "react";
import {
  FINAL_RESULTS_KEY,
  QUIZ_PROGRESS_KEY,
  parseSavedProgress,
  parseSavedResults,
  readStored,
  writeStored,
} from "./_storage.ts";
import type { QuizAction, QuizState } from "./_quiz-state";

type PersistedQuizState = Pick<
  QuizState,
  "hydrated" | "view" | "questions" | "answers" | "currentQuestionIndex" | "mode"
>;

/**
 * Owns the quiz's two storage effects.
 *
 * On mount it reads the saved round and hands it to the reducer as a `hydrate`
 * action — the reducer decides what that means for the screen and the draft.
 * After hydration it saves the in-progress round whenever the state that makes
 * up a saved progress changes. `onSaved` (the "progress saved" toast) fires
 * only when the write reported success.
 */
export function useQuizPersistence(
  state: PersistedQuizState,
  dispatch: Dispatch<QuizAction>,
  onSaved?: () => void,
): boolean {
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  useEffect(() => {
    const savedResults = parseSavedResults(readStored(FINAL_RESULTS_KEY));
    // Saved results win over a half-finished round, exactly as the controller
    // did when it read both keys itself.
    const savedProgress = savedResults ? null : parseSavedProgress(readStored(QUIZ_PROGRESS_KEY));
    dispatch({ type: "hydrate", results: savedResults, progress: savedProgress });
  }, [dispatch]);

  useEffect(() => {
    if (!state.hydrated) return;
    if (state.view !== "quiz" || state.questions.length === 0 || Object.keys(state.answers).length === 0) {
      return;
    }
    const dataToSave = {
      questions: state.questions,
      userAnswers: state.answers,
      currentQuestionIndex: state.currentQuestionIndex,
      selectedMode: state.mode,
    };
    if (writeStored(QUIZ_PROGRESS_KEY, JSON.stringify(dataToSave))) {
      onSavedRef.current?.();
    }
  }, [state.hydrated, state.view, state.questions, state.answers, state.currentQuestionIndex, state.mode]);

  return state.hydrated;
}
