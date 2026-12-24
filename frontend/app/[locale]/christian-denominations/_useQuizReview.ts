"use client";
import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { fetchQuestions } from "../../../lib/api";
import { FINAL_RESULTS_KEY, removeStored } from "./_storage";
import { describeQuestionsError } from "./_quiz-controller-helpers";
import type { QuizAction, QuizState } from "./_quiz-state";
export function useQuizReview(quiz: QuizState, dispatch: Dispatch<QuizAction>) {
  const { view: currentView, mode: selectedMode, questions, answers: userAnswers, hydrated } = quiz;
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const reviewPushedRef = useRef(false);
  const autoReviewRef = useRef(false);
  const clearReviewParam = useCallback(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("review")) return;
    url.searchParams.delete("review");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);
  const ensureReviewQuestions = useCallback(async (): Promise<boolean> => {
    if (questions.length > 0) return true;
    if (isReviewLoading) return false;
    setIsReviewLoading(true);
    setReviewError(null);
    try {
      const loaded = await fetchQuestions(selectedMode ?? "quick");
      dispatch({ type: "questionsLoaded", questions: loaded });
      return true;
    } catch (err) {
      console.error(err);
      setReviewError(describeQuestionsError(err));
      return false;
    } finally {
      setIsReviewLoading(false);
    }
  }, [dispatch, isReviewLoading, questions.length, selectedMode]);
  const handleReviewAnswers = async () => {
    if (currentView === "review") return;
    if (!(await ensureReviewQuestions())) return;
    setReviewError(null);
    const url = new URL(window.location.href);
    url.searchParams.set("review", "1");
    window.history.pushState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    reviewPushedRef.current = true;
    dispatch({ type: "reviewStarted" });
  };
  const handleExitReview = useCallback(() => {
    if (reviewPushedRef.current) {
      reviewPushedRef.current = false;
      window.history.back();
    } else {
      const url = new URL(window.location.href);
      url.searchParams.delete("review");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
    dispatch({ type: "backToResults" });
  }, [dispatch]);
  const handleBackToQuizFromError = () => {
    removeStored(FINAL_RESULTS_KEY);
    clearReviewParam();
    dispatch({ type: "backToQuiz" });
  };
  useEffect(() => {
    if (!hydrated) return;
    const wantsReview = new URLSearchParams(window.location.search).get("review") === "1";
    if (!wantsReview) {
      if (currentView === "review") dispatch({ type: "backToResults" });
      return;
    }
    if (currentView === "review") return;
    if (currentView === "results" && Object.keys(userAnswers).length > 0) {
      if (questions.length > 0) {
        dispatch({ type: "reviewStarted" });
        return;
      }
      if (autoReviewRef.current) return;
      autoReviewRef.current = true;
      void ensureReviewQuestions().then((ok) => {
        if (!ok) {
          autoReviewRef.current = false;
          clearReviewParam();
          return;
        }
        dispatch({ type: "reviewStarted" });
      });
      return;
    }
    if (
      currentView === "mode-select" ||
      currentView === "instructions" ||
      currentView === "quiz"
    ) {
      clearReviewParam();
    }
  }, [
    hydrated,
    currentView,
    questions.length,
    userAnswers,
    ensureReviewQuestions,
    clearReviewParam,
    dispatch,
  ]);
  useEffect(() => {
    const handlePopState = () => {
      const wantsReview = new URLSearchParams(window.location.search).get("review") === "1";
      if (!wantsReview) {
        reviewPushedRef.current = false;
        if (currentView === "review") dispatch({ type: "backToResults" });
        return;
      }
      if (currentView === "results" && Object.keys(userAnswers).length > 0) {
        autoReviewRef.current = false;
        if (questions.length > 0) dispatch({ type: "reviewStarted" });
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [currentView, dispatch, questions.length, userAnswers]);
  return {
    isReviewLoading,
    reviewError,
    clearReviewParam,
    handleReviewAnswers,
    handleExitReview,
    handleBackToQuizFromError,
  };
}
