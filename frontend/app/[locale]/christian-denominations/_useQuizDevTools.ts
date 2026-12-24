"use client";
import type { Dispatch, RefObject } from "react";
import { calculateResults, fetchDevProfile, fetchQuestions } from "../../../lib/api";
import { ApiError } from "../../../lib/http";
import { describeCalculationError, describeQuestionsError } from "./_quiz-controller-helpers";
import type { QuizAction, QuizState } from "./_quiz-state";
import type { Question, UserResponse } from "./_types";
interface QuizDevToolsOptions {
  quiz: QuizState;
  dispatch: Dispatch<QuizAction>;
  devCode: string;
  completionSourceRef: RefObject<"quiz" | "dev">;
  setIsCalculating: (value: boolean) => void;
  setCalcError: (value: { heading: string; message: string } | null) => void;
  setShowDevModal: (value: boolean) => void;
}
export function useQuizDevTools({
  quiz,
  dispatch,
  devCode,
  completionSourceRef,
  setIsCalculating,
  setCalcError,
  setShowDevModal,
}: QuizDevToolsOptions) {
  const { mode: selectedMode, questions } = quiz;
  const loadDevQuestionPool = async (): Promise<Question[] | null> => {
    if (questions.length > 0) return questions;
    try {
      const pool = await fetchQuestions(selectedMode ?? "quick");
      dispatch({ type: "questionsLoaded", questions: pool });
      return pool;
    } catch (err) {
      console.error(err);
      dispatch({ type: "calculationStarted" });
      setCalcError({ heading: "Results are not ready", message: describeQuestionsError(err) });
      return null;
    }
  };
  const handleDevAutoFill = async () => {
    completionSourceRef.current = "dev";
    setCalcError(null);
    setIsCalculating(true);
    const pool = await loadDevQuestionPool();
    if (!pool) {
      setIsCalculating(false);
      return;
    }
    const dummyAnswers: Record<string, UserResponse> = {};
    pool.forEach((q) => {
      const randomAnswerIndex = Math.floor(Math.random() * q.answers.length);
      const randomCertainty = Math.floor(Math.random() * 4);
      const randomTolerance = Math.floor(Math.random() * 5);
      dummyAnswers[q.id] = {
        questionId: q.id,
        answerId: q.answers[randomAnswerIndex].id,
        certainty: randomCertainty,
        tolerance: randomTolerance,
        isSilence: false,
      };
    });
    dispatch({ type: "replaceAnswers", answers: dummyAnswers });
    dispatch({ type: "calculationStarted" });
    try {
      const data = await calculateResults(dummyAnswers);
      dispatch({ type: "calculationSucceeded", data });
    } catch (error) {
      console.error("Failed to calculate:", error);
      setCalcError(describeCalculationError(error));
    } finally {
      setIsCalculating(false);
    }
  };
  const handleDevDenomFill = async (denomId: string) => {
    completionSourceRef.current = "dev";
    setCalcError(null);
    setIsCalculating(true);
    dispatch({ type: "calculationStarted" });
    setShowDevModal(false);
    try {
      const pool = await loadDevQuestionPool();
      if (!pool) return;
      const profileData = await fetchDevProfile(denomId, devCode.trim()).catch((profileError: unknown) => {
        console.error("Dev profile failed:", profileError);
        dispatch({ type: "replaceAnswers", answers: {} });
        throw profileError;
      });
      const finalAnswers: Record<string, UserResponse> = {};
      pool.forEach((q) => {
        const response = profileData[q.id];
        if (response) finalAnswers[q.id] = response;
      });
      dispatch({ type: "replaceAnswers", answers: finalAnswers });
      const data = await calculateResults(finalAnswers);
      dispatch({ type: "calculationSucceeded", data });
    } catch (error) {
      console.error("Failed to execute dev test:", error);
      const codeRefused =
        error instanceof ApiError && error.status === 404 && error.message === "Not found";
      setCalcError(
        codeRefused
          ? {
              heading: "Developer tools are locked",
              message:
                "This deployment did not accept your access code. A live worker needs the DEV_TOOLS_CODE secret, and the code you typed must match it.",
            }
          : describeCalculationError(error)
      );
    } finally {
      setIsCalculating(false);
    }
  };
  return { handleDevAutoFill, handleDevDenomFill };
}
