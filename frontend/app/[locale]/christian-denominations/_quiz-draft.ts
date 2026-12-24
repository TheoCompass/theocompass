import { MAX_MULTI_SELECT } from "./_constants.ts";
import type { Question, UserResponse } from "./_types";
import type { SavedQuizProgress } from "./_storage";
export type SilenceType = "apathetic" | "hostile";
export type SilenceSource = "answer-none" | "rail";
export interface QuizDraft {
  selectedAnswers: string[];
  expandedInfo: string | null;
  isSilenceSelected: boolean;
  silenceType: SilenceType | null;
  silenceSource: SilenceSource | null;
  multiSelectEnabled: boolean;
  certainty: number;
  tolerance: number;
}
export function emptyDraft(): QuizDraft {
  return {
    selectedAnswers: [],
    expandedInfo: null,
    isSilenceSelected: false,
    silenceType: null,
    silenceSource: null,
    multiSelectEnabled: false,
    certainty: 2,
    tolerance: 2,
  };
}
export function draftFromSavedAnswer(savedAnswer: UserResponse): QuizDraft {
  const restoredAnswers = (
    savedAnswer.isSilence
      ? []
      : savedAnswer.answerIds && savedAnswer.answerIds.length > 0
        ? savedAnswer.answerIds
        : savedAnswer.answerId && savedAnswer.answerId !== "skipped"
          ? [savedAnswer.answerId]
          : []
  ).slice(0, MAX_MULTI_SELECT);
  return {
    selectedAnswers: restoredAnswers,
    expandedInfo: null,
    isSilenceSelected: savedAnswer.isSilence,
    silenceType: savedAnswer.silenceType ?? (savedAnswer.isSilence ? "apathetic" : null),
    silenceSource: savedAnswer.isSilence ? (savedAnswer.silenceSource ?? "rail") : null,
    multiSelectEnabled: restoredAnswers.length > 1,
    certainty: savedAnswer.certainty,
    tolerance: savedAnswer.tolerance,
  };
}
function questionAt(questions: Question[], index: number): Question | undefined {
  return index >= 0 && index < questions.length ? questions[index] : undefined;
}
export function draftForCurrent(
  answers: Record<string, UserResponse>,
  questions: Question[],
  index: number,
): QuizDraft {
  const question = questionAt(questions, index);
  const savedAnswer = question ? answers[question.id] : undefined;
  return savedAnswer ? draftFromSavedAnswer(savedAnswer) : emptyDraft();
}
export function draftForSavedProgress(progress: SavedQuizProgress): QuizDraft {
  const question = questionAt(progress.questions, progress.currentQuestionIndex);
  const savedDraft = progress.draft;
  if (
    savedDraft &&
    question &&
    savedDraft.questionId === question.id &&
    savedDraft.draft.selectedAnswers.every((id) => question.answers.some((option) => option.id === id))
  ) {
    return {
      ...savedDraft.draft,
      selectedAnswers: savedDraft.draft.selectedAnswers.slice(0, MAX_MULTI_SELECT),
    };
  }
  return draftForCurrent(progress.userAnswers, progress.questions, progress.currentQuestionIndex);
}
export function answerFromDraft(questionId: string, draft: QuizDraft): UserResponse {
  return {
    questionId,
    answerId: draft.isSilenceSelected
      ? `silence_${draft.silenceType}`
      : draft.selectedAnswers[0] || "skipped",
    answerIds: draft.isSilenceSelected ? [] : draft.selectedAnswers.slice(0, MAX_MULTI_SELECT),
    certainty: draft.certainty,
    tolerance: draft.tolerance,
    isSilence: draft.isSilenceSelected,
    silenceType: draft.silenceType || undefined,
    silenceSource: draft.isSilenceSelected ? (draft.silenceSource ?? undefined) : undefined,
  };
}
export function recordAnswer(
  answers: Record<string, UserResponse>,
  questionId: string,
  draft: QuizDraft,
): Record<string, UserResponse> {
  return { ...answers, [questionId]: answerFromDraft(questionId, draft) };
}
export function clearedSilenceDraft(draft: QuizDraft): QuizDraft {
  return {
    ...draft,
    selectedAnswers: [],
    expandedInfo: null,
    isSilenceSelected: false,
    silenceType: null,
    silenceSource: null,
    certainty: 2,
    tolerance: 2,
  };
}
