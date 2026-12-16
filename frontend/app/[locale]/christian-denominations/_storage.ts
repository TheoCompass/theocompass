/**
 * Browser persistence for the quiz.
 *
 * `localStorage` is untrusted input: a restored payload may come from an older
 * build, a hand edit, or a partial write. Parsing therefore validates the
 * shape and returns null (start fresh) instead of handing half a payload to
 * React. Storage access itself is wrapped too -- Safari private mode and a
 * full quota throw on setItem, blocked-site settings throw on getItem.
 */

import type { DenominationMatch, Question, UserResponse } from "./_types";
import type { RankedFamily } from "./_helpers";
import type { Label } from "./TheologicalLabelCloud";
import type { QuizDraft } from "./_quiz-state";
import {
  isFiniteNumber,
  isDenominationMatch,
  isFamilyMatch,
  isLabel,
  isNumberRecord,
  isQuestion,
  isRecord,
  isUserResponse,
} from "../../../lib/guards.ts";

// The shape guards moved to `lib/guards.ts` (the API layer uses them too).
// Still exported from here for existing importers of the storage module.
export { isDenominationMatch, isFamilyMatch, isQuestion, isUserResponse } from "../../../lib/guards.ts";

export const QUIZ_PROGRESS_KEY = "theocompass_quiz_progress";
export const FINAL_RESULTS_KEY = "theocompass_final_results";

export type QuizMode = "quick" | "standard" | "deep";

/**
 * The still-editable answer on screen, saved together with the question it
 * belongs to. A draft restored against any other question would put one
 * question's selections onto another, so the question id travels with it.
 */
export interface SavedQuizDraft {
  questionId: string;
  draft: QuizDraft;
}

export interface SavedQuizProgress {
  questions: Question[];
  userAnswers: Record<string, UserResponse>;
  currentQuestionIndex: number;
  selectedMode: QuizMode | null;
  /** Null or absent in payloads written before drafts were saved. */
  draft?: SavedQuizDraft | null;
}

export interface SavedQuizResults {
  matches: DenominationMatch[];
  familyMatches: RankedFamily[];
  userDimCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
  selectedMode: QuizMode | null;
  answeredCount: number;
  /**
   * The answers that produced these results, so "Review answers" can reopen
   * them after a reload. Older payloads have none and parse as `{}`.
   */
  userAnswers: Record<string, UserResponse>;
}

export function isQuizMode(value: unknown): value is QuizMode {
  return value === "quick" || value === "standard" || value === "deep";
}

function parseSavedDraft(value: unknown): SavedQuizDraft | null {
  if (!isRecord(value)) return null;
  if (typeof value.questionId !== "string" || value.questionId.length === 0) return null;
  const draft = value.draft;
  if (!isRecord(draft)) return null;
  const { selectedAnswers, expandedInfo, isSilenceSelected, silenceType, silenceSource, multiSelectEnabled, certainty, tolerance } = draft;
  if (!Array.isArray(selectedAnswers) || !selectedAnswers.every((id) => typeof id === "string")) return null;
  if (!(expandedInfo === null || typeof expandedInfo === "string")) return null;
  if (typeof isSilenceSelected !== "boolean" || typeof multiSelectEnabled !== "boolean") return null;
  if (!(silenceType === null || silenceType === "apathetic" || silenceType === "hostile")) return null;
  if (!(silenceSource === null || silenceSource === "answer-none" || silenceSource === "rail")) return null;
  if (!isFiniteNumber(certainty) || !isFiniteNumber(tolerance)) return null;
  return {
    questionId: value.questionId,
    draft: {
      selectedAnswers: [...selectedAnswers],
      expandedInfo,
      isSilenceSelected,
      silenceType,
      silenceSource,
      multiSelectEnabled,
      certainty,
      tolerance,
    },
  };
}

/**
 * Validate an answer map strictly: one malformed entry rejects the whole map,
 * because a partial map would make the quiz look answered where it is not.
 */
function parseUserAnswers(value: unknown): Record<string, UserResponse> | null {
  if (!isRecord(value)) return null;
  const userAnswers: Record<string, UserResponse> = {};
  for (const [key, answer] of Object.entries(value)) {
    if (!isUserResponse(answer)) return null;
    userAnswers[key] = answer;
  }
  return userAnswers;
}

/**
 * Parse saved in-progress quiz. Every restored answer must be a complete
 * `UserResponse`; the next render calls `restoreQuestionState` on it.
 */
export function parseSavedProgress(raw: string | null): SavedQuizProgress | null {
  if (!raw) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  if (!Array.isArray(data.questions) || data.questions.length === 0) return null;

  const questions: Question[] = [];
  for (const question of data.questions) {
    if (!isQuestion(question)) return null;
    questions.push(question);
  }

  const userAnswers = parseUserAnswers(data.userAnswers);
  if (!userAnswers) return null;

  const rawIndex = data.currentQuestionIndex;
  const currentQuestionIndex =
    isFiniteNumber(rawIndex) &&
    Number.isInteger(rawIndex) &&
    rawIndex >= 0 &&
    rawIndex < questions.length
      ? rawIndex
      : 0;

  // The draft is optional (older payloads) and only used when it was written
  // for the question at the saved index and picks answers that question has.
  // Anything else is ignored, and the saved committed answer stays the draft.
  const currentQuestion = questions[currentQuestionIndex];
  const parsedDraft = parseSavedDraft(data.draft);
  const draft =
    parsedDraft &&
    parsedDraft.questionId === currentQuestion.id &&
    parsedDraft.draft.selectedAnswers.every((id) => currentQuestion.answers.some((option) => option.id === id))
      ? parsedDraft
      : null;

  return {
    questions,
    userAnswers,
    currentQuestionIndex,
    selectedMode: isQuizMode(data.selectedMode) ? data.selectedMode : null,
    draft,
  };
}

/**
 * Parse saved final results. A payload without a usable `matches` list means
 * "no result to show" (the caller falls back to saved progress); optional
 * fields that are missing or malformed get safe defaults.
 */
export function parseSavedResults(raw: string | null): SavedQuizResults | null {
  if (!raw) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  if (!Array.isArray(data.matches) || data.matches.length === 0) return null;

  const matches: DenominationMatch[] = [];
  for (const match of data.matches) {
    if (!isDenominationMatch(match)) return null;
    matches.push(match);
  }

  const familyMatches: RankedFamily[] = [];
  if (Array.isArray(data.familyMatches)) {
    for (const family of data.familyMatches) {
      if (isFamilyMatch(family)) familyMatches.push(family);
    }
  }

  return {
    matches,
    familyMatches,
    userDimCoords: isNumberRecord(data.userDimCoords) ? data.userDimCoords : {},
    userTolerance: isFiniteNumber(data.userTolerance) ? data.userTolerance : 50,
    userCertainty: isFiniteNumber(data.userCertainty) ? data.userCertainty : 50,
    userLabels: Array.isArray(data.userLabels) ? data.userLabels.filter(isLabel) : [],
    selectedMode: isQuizMode(data.selectedMode) ? data.selectedMode : null,
    answeredCount: isFiniteNumber(data.answeredCount) ? data.answeredCount : 0,
    userAnswers: parseUserAnswers(data.userAnswers) ?? {},
  };
}

export type SavedQuizState = "not-started" | "in-progress" | "results";

/**
 * What the quiz entry button should offer. Saved results win over a partial
 * round, matching `useQuizPersistence` hydration. Invalid payloads are ignored.
 */
export function savedQuizState(
  resultsRaw: string | null,
  progressRaw: string | null,
): SavedQuizState {
  if (parseSavedResults(resultsRaw)) return "results";
  if (parseSavedProgress(progressRaw)) return "in-progress";
  return "not-started";
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStored(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Returns false when the write did not happen (quota, private mode, disabled). */
export function writeStored(key: string, value: string): boolean {
  try {
    const store = storage();
    if (!store) return false;
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStored(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // Nothing to do: the key simply stays in a storage we cannot reach.
  }
}
