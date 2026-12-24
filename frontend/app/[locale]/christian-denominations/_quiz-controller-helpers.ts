import { D1_LIMIT_HEADING, D1_LIMIT_QUIZ_NOTE, d1LimitMessage, isD1LimitError } from "../../../lib/d1-limit";
import { isNetworkError } from "../../../lib/http";
import type { Label } from "./TheologicalLabelCloud";
import { FINAL_RESULTS_KEY, writeStored } from "./_storage";
import type { Answer, UserResponse } from "./_types";
export const EXPORT_ERROR_MESSAGE =
  "Couldn't create the image — try again, or take a screenshot if it keeps failing.";
export function persistFinalResults(snapshot: {
  matches: unknown[];
  familyMatches: unknown[];
  userDimCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
  selectedMode: "quick" | "standard" | "deep" | null;
  answeredCount: number;
  userAnswers: Record<string, UserResponse>;
}): boolean {
  const saved = writeStored(
    FINAL_RESULTS_KEY,
    JSON.stringify({ ...snapshot, timestamp: new Date().getTime() })
  );
  if (!saved) {
    console.error("Failed to save results: browser storage is unavailable or full");
  }
  return saved;
}
export function describeCalculationError(error: unknown): { heading: string; message: string } {
  if (isD1LimitError(error)) {
    return {
      heading: D1_LIMIT_HEADING,
      message: `${d1LimitMessage(error)} ${D1_LIMIT_QUIZ_NOTE}`,
    };
  }
  return {
    heading: "Results are not ready",
    message:
      "The calculation could not be completed. Your answers are still saved in this browser, so nothing is lost — try again, or go back to the quiz.",
  };
}
export function describeQuestionsError(error: unknown): string {
  if (isNetworkError(error)) {
    return "We couldn't reach TheoCompass. Check your connection, then try again.";
  }
  return "The questions could not be loaded just now. Please try again in a moment.";
}
export function stripFromResultsParam(target: string): string {
  try {
    const url = new URL(target, window.location.origin);
    if (url.origin !== window.location.origin || url.searchParams.get("from") !== "results") {
      return target;
    }
    url.searchParams.delete("from");
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return target;
  }
}
export function shuffleAnswers(answers: Answer[]): Answer[] {
  const shuffled = [...answers];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
