"use client";
import type { Dispatch, RefObject } from "react";
import { trackEvent } from "../../../lib/gtag";
import { calculateResults, createQuizSessionId, fetchQuestions, recordQuizCompletion } from "../../../lib/api";
import { D1_LIMIT_HEADING, d1LimitMessage, isD1LimitError } from "../../../lib/d1-limit";
import { FINAL_RESULTS_KEY, QUIZ_PROGRESS_KEY, removeStored } from "./_storage";
import { describeCalculationError, describeQuestionsError, persistFinalResults } from "./_quiz-controller-helpers";
import { recordAnswer, type QuizAction, type QuizState } from "./_quiz-state";
import { QUIZ_CATEGORY_LABELS } from "./_constants";
import type { UserResponse } from "./_types";
interface QuizFlowOptions {
  quiz: QuizState;
  dispatch: Dispatch<QuizAction>;
  isLoading: boolean;
  error: string | null;
  skipResultsSaveRef: RefObject<boolean>;
  completionSourceRef: RefObject<"quiz" | "dev">;
  setIsLoading: (value: boolean) => void;
  setError: (value: string | null) => void;
  setIsCalculating: (value: boolean) => void;
  setCalcError: (value: { heading: string; message: string } | null) => void;
  setExportError: (value: string | null) => void;
  setShowMultiSelectModal: (value: boolean) => void;
  setShowCategoryTransition: (value: boolean) => void;
  setShowRestartModal: (value: boolean) => void;
  setTransitionCategoryName: (value: string) => void;
  setShowSpecific: (value: boolean) => void;
  setActiveOnly: (value: boolean) => void;
  clearReviewParam: () => void;
}
export function useQuizFlow({
  quiz,
  dispatch,
  isLoading,
  error,
  skipResultsSaveRef,
  completionSourceRef,
  setIsLoading,
  setError,
  setIsCalculating,
  setCalcError,
  setExportError,
  setShowMultiSelectModal,
  setShowCategoryTransition,
  setShowRestartModal,
  setTransitionCategoryName,
  setShowSpecific,
  setActiveOnly,
  clearReviewParam,
}: QuizFlowOptions) {
  const {
    mode: selectedMode,
    questions,
    currentQuestionIndex,
    answers: userAnswers,
    draft,
  } = quiz;
  const handleConfirmRestart = () => {
    skipResultsSaveRef.current = false;
    completionSourceRef.current = "quiz";
    setCalcError(null);
    setExportError(null);
    removeStored(QUIZ_PROGRESS_KEY);
    removeStored(FINAL_RESULTS_KEY);
    dispatch({ type: "restart" });
    setShowMultiSelectModal(false);
    setShowSpecific(true);
    setActiveOnly(false);
    setShowRestartModal(false);
    clearReviewParam();
  };
  const startInstructions = async (mode: "quick" | "standard" | "deep") => {
    skipResultsSaveRef.current = false;
    completionSourceRef.current = "quiz";
    clearReviewParam();
    dispatch({ type: "startInstructions", mode });
    setIsLoading(true);
    setError(null);
    try {
      dispatch({ type: "questionsLoaded", questions: await fetchQuestions(mode) });
    } catch (err) {
      console.error(err);
      setError(
        isD1LimitError(err)
          ? `${D1_LIMIT_HEADING}. ${d1LimitMessage(err)}`
          : describeQuestionsError(err)
      );
    } finally {
      setIsLoading(false);
    }
  };
  const startQuiz = () => {
    if (isLoading || error || questions.length === 0) return;
    setShowMultiSelectModal(false);
    dispatch({ type: "startQuiz" });
  };
  const handleToggleAnswer = (answerId: string) => {
    dispatch({ type: "toggleAnswer", answerId });
  };
  const handleEnableMultiSelect = () => {
    dispatch({ type: "enableMultiSelect" });
    setShowMultiSelectModal(false);
  };
  const handleDisableMultiSelect = () => {
    dispatch({ type: "disableMultiSelect" });
  };
  const handleSilenceClick = (
    type: "apathetic" | "hostile",
    source: "answer-none" | "rail" = "rail"
  ) => {
    dispatch({ type: "silenceClick", silenceType: type, source });
  };
  const handleNoneOfTheAbove = () => handleSilenceClick("apathetic", "answer-none");
  const toggleInfo = (answerId: string) => {
    dispatch({ type: "toggleInfo", answerId });
  };
  const handleNext = async () => {
    const currentQ = questions[currentQuestionIndex];
    const newAnswers = recordAnswer(userAnswers, currentQ.id, draft);
    if (currentQuestionIndex < questions.length - 1) {
      const nextIndex = currentQuestionIndex + 1;
      const nextQuestion = questions[nextIndex];
      const currentCategory = QUIZ_CATEGORY_LABELS[currentQ.category] || currentQ.category;
      const nextCategory = QUIZ_CATEGORY_LABELS[nextQuestion?.category] || nextQuestion?.category;
      if (nextQuestion && currentCategory !== nextCategory) {
        setTransitionCategoryName(nextCategory);
        setShowCategoryTransition(true);
      }
      setShowMultiSelectModal(false);
      dispatch({ type: "next" });
    } else {
      setShowMultiSelectModal(false);
      dispatch({ type: "next" });
      void runCalculation(newAnswers);
    }
  };
  const runCalculation = async (answers: Record<string, UserResponse>) => {
    setIsCalculating(true);
    setCalcError(null);
    setExportError(null);
    dispatch({ type: "calculationStarted" });
    try {
      const data = await calculateResults(answers);
      const answerCount = Object.keys(answers).length;
      let saved = false;
      if (!skipResultsSaveRef.current) {
        saved = persistFinalResults({
          matches: data.matches,
          familyMatches: data.familyMatches || [],
          userDimCoords: data.userDimCoords,
          userTolerance: data.userTolerance ?? 50,
          userCertainty: data.userCertainty ?? 50,
          userLabels: data.userLabels,
          selectedMode,
          answeredCount: answerCount,
          userAnswers: answers,
        });
      }
      dispatch({
        type: "calculationSucceeded",
        data,
        answeredCount: answerCount,
        saved,
      });
      const countsAsStatistic = completionSourceRef.current !== "dev";
      if (countsAsStatistic) {
        trackEvent("quiz_complete", {
          quiz_mode: selectedMode || "quick",
          questions_answered: answerCount,
          top_match: data.matches[0]?.name || "unknown",
          top_match_score: data.matches[0]?.matchPercentage || 0,
          user_tolerance: data.userTolerance ?? 50,
          user_certainty: data.userCertainty ?? 50,
        });
      }
      removeStored(QUIZ_PROGRESS_KEY);
      if (countsAsStatistic) {
        void recordQuizCompletion({
          sessionId: createQuizSessionId(),
          mode: selectedMode ?? "quick",
          answeredCount: answerCount,
          topFamily: data.matches[0]?.family ?? null,
          topMatchId: data.matches[0]?.id ?? null,
          topMatchName: data.matches[0]?.name ?? null,
          topMatchScore: data.matches[0]?.matchPercentage ?? null,
          userTolerance: data.userTolerance ?? 50,
          userCertainty: data.userCertainty ?? 50,
        });
      }
    } catch (error) {
      console.error("API error:", error);
      setCalcError(describeCalculationError(error));
    } finally {
      setIsCalculating(false);
    }
  };
  const handleBack = () => {
    if (currentQuestionIndex > 0) {
      setShowMultiSelectModal(false);
      dispatch({ type: "back" });
    }
  };
  return {
    handleConfirmRestart,
    startInstructions,
    startQuiz,
    handleToggleAnswer,
    handleEnableMultiSelect,
    handleDisableMultiSelect,
    handleSilenceClick,
    handleNoneOfTheAbove,
    toggleInfo,
    handleNext,
    runCalculation,
    handleBack,
  };
}
