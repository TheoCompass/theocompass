"use client";
import { useRef, useState, type Dispatch, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { FINAL_RESULTS_KEY, QUIZ_PROGRESS_KEY, removeStored } from "./_storage";
import { persistFinalResults, stripFromResultsParam } from "./_quiz-controller-helpers";
import type { QuizAction, QuizState } from "./_quiz-state";
export function useQuizLeave(
  quiz: QuizState,
  dispatch: Dispatch<QuizAction>,
  skipResultsSaveRef: RefObject<boolean>
) {
  const router = useRouter();
  const { mode: selectedMode, results: quizResults, answers: userAnswers, answeredCount } = quiz;
  const {
    matches: matchResults,
    familyMatches,
    userCoords,
    userTolerance,
    userCertainty,
    userLabels,
  } = quizResults;
  const [showBackModal, setShowBackModal] = useState(false);
  const [saveResultsError, setSaveResultsError] = useState<string | null>(null);
  const leaveTargetRef = useRef("/");
  const requestLeaveResults = (target: string) => {
    leaveTargetRef.current = target;
    setSaveResultsError(null);
    setShowBackModal(true);
  };
  const closeBackModal = () => {
    leaveTargetRef.current = "/";
    setSaveResultsError(null);
    setShowBackModal(false);
  };
  const takeLeaveTarget = () => {
    const target = leaveTargetRef.current;
    leaveTargetRef.current = "/";
    setShowBackModal(false);
    return target;
  };
  const handleConfirmBack = () => {
    router.push(takeLeaveTarget());
  };
  const handleLeaveKeepingResults = () => {
    removeStored(QUIZ_PROGRESS_KEY);
    router.push(takeLeaveTarget());
  };
  const handleSaveResultsAndLeave = () => {
    if (matchResults.length === 0) {
      setSaveResultsError("There are no results to save yet. Stay and recalculate, then try again.");
      return;
    }
    const saved = persistFinalResults({
      matches: matchResults,
      familyMatches,
      userDimCoords: userCoords,
      userTolerance,
      userCertainty,
      userLabels,
      selectedMode,
      answeredCount,
      userAnswers,
    });
    if (!saved) {
      setSaveResultsError(
        "We couldn't save your results in this browser. Check that this site is allowed to store data, then try again.",
      );
      return;
    }
    dispatch({ type: "markResultsSaved" });
    removeStored(QUIZ_PROGRESS_KEY);
    setSaveResultsError(null);
    router.push(takeLeaveTarget());
  };
  const handleLeaveDeletingResults = () => {
    skipResultsSaveRef.current = true;
    removeStored(FINAL_RESULTS_KEY);
    removeStored(QUIZ_PROGRESS_KEY);
    setSaveResultsError(null);
    router.push(stripFromResultsParam(takeLeaveTarget()));
  };
  const guardResultsLink = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element).closest?.("a[href]");
    if (!anchor || anchor.getAttribute("target") || anchor.hasAttribute("download")) return;
    const href = anchor.getAttribute("href") ?? "";
    let target = href;
    if (href && !href.startsWith("/") && !href.startsWith("#")) {
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      target = `${url.pathname}${url.search}${url.hash}`;
    }
    if (!target.startsWith("/") || target.startsWith("//")) return;
    event.preventDefault();
    if (process.env.NODE_ENV !== "production") {
      console.debug("[results-leave] intercepted link", { href, target, matches: matchResults.length });
    }
    requestLeaveResults(target);
  };
  return {
    showBackModal,
    saveResultsError,
    requestLeaveResults,
    closeBackModal,
    handleConfirmBack,
    handleLeaveKeepingResults,
    handleSaveResultsAndLeave,
    handleLeaveDeletingResults,
    guardResultsLink,
  };
}
