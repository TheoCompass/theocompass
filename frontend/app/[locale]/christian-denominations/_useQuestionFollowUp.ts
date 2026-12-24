"use client";
import { useEffect, useId, useRef } from "react";
export function useQuestionFollowUp(
  currentQuestionId: string,
  selectedAnswerCount: number,
  isSilenceSelected: boolean,
  multiSelectEnabled: boolean
) {
  const questionHeadingId = useId();
  const convictionPanelRef = useRef<HTMLElement>(null);
  const previousQuestionId = useRef(currentQuestionId);
  const followUpScrolledFor = useRef<string | null>(null);
  const followUpStatusRef = useRef<HTMLParagraphElement>(null);
  const lastQuestionId = useRef(currentQuestionId);
  const showConviction = selectedAnswerCount > 0 && !isSilenceSelected;
  const lastShowConviction = useRef(showConviction);
  useEffect(() => {
    if (previousQuestionId.current === currentQuestionId) return;
    previousQuestionId.current = currentQuestionId;
    if (followUpStatusRef.current) followUpStatusRef.current.textContent = "";
    document.getElementById(questionHeadingId)?.focus({ preventScroll: true });
  }, [currentQuestionId, questionHeadingId]);
  useEffect(() => {
    const questionChanged = lastQuestionId.current !== currentQuestionId;
    const wasAnswered = lastShowConviction.current;
    lastQuestionId.current = currentQuestionId;
    lastShowConviction.current = showConviction;
    if (questionChanged) {
      followUpScrolledFor.current = null;
      return;
    }
    if (wasAnswered || !showConviction || multiSelectEnabled) return;
    if (followUpScrolledFor.current === currentQuestionId) return;
    if (window.matchMedia("(min-width: 64rem)").matches) return;
    const panel = convictionPanelRef.current;
    if (!panel) return;
    followUpScrolledFor.current = currentQuestionId;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
    panel.focus({ preventScroll: true });
    if (followUpStatusRef.current) {
      followUpStatusRef.current.textContent =
        "Follow-up questions are now available. How sure are you? How many views are acceptable?";
    }
  }, [showConviction, multiSelectEnabled, currentQuestionId]);
  return { questionHeadingId, convictionPanelRef, followUpStatusRef, showConviction };
}
