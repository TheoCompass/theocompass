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
import type { QuizAction, QuizDraft, QuizState } from "./_quiz-state";
type PersistedQuizState = Pick<
  QuizState,
  "hydrated" | "view" | "questions" | "answers" | "currentQuestionIndex" | "mode" | "draft"
>;
function draftHasProgress(draft: QuizDraft): boolean {
  return draft.selectedAnswers.length > 0 || draft.isSilenceSelected;
}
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
    const savedProgress = savedResults ? null : parseSavedProgress(readStored(QUIZ_PROGRESS_KEY));
    dispatch({ type: "hydrate", results: savedResults, progress: savedProgress });
  }, [dispatch]);
  useEffect(() => {
    if (!state.hydrated) return;
    if (state.view !== "quiz" || state.questions.length === 0) return;
    const question = state.questions[state.currentQuestionIndex];
    if (!question) return;
    if (Object.keys(state.answers).length === 0 && !draftHasProgress(state.draft)) return;
    const dataToSave = {
      questions: state.questions,
      userAnswers: state.answers,
      currentQuestionIndex: state.currentQuestionIndex,
      selectedMode: state.mode,
      draft: { questionId: question.id, draft: state.draft },
    };
    if (writeStored(QUIZ_PROGRESS_KEY, JSON.stringify(dataToSave))) {
      onSavedRef.current?.();
    }
  }, [
    state.hydrated,
    state.view,
    state.questions,
    state.answers,
    state.currentQuestionIndex,
    state.mode,
    state.draft,
  ]);
  return state.hydrated;
}
