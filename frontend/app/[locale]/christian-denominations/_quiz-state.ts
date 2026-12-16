/**
 * The quiz's state machine as a pure reducer.
 *
 * Everything that decides *what the quiz shows and what it remembers* lives
 * here: which step is on screen, the questions and answers, the per-question
 * draft (selection, silence, certainty, tolerance, multi-select), the results
 * payload and hydration from saved progress. The controller keeps only the
 * transient presentation state (modals, tutorial, export spinners) and calls
 * `dispatch` from its handlers.
 *
 * Keeping this file free of React means the transitions can be tested in Node
 * directly (`_quiz-state.test.ts`).
 */
import { MAX_MULTI_SELECT } from "./_constants.ts";
import type {
  CalculateResponse,
  DenominationMatch,
  Question,
  RankedFamily,
  UserResponse,
} from "./_types";
import type { Label } from "./TheologicalLabelCloud";
import type { QuizMode, SavedQuizProgress, SavedQuizResults } from "./_storage";

export type QuizView = "mode-select" | "instructions" | "quiz" | "results" | "review";
export type SilenceType = "apathetic" | "hostile";
export type SilenceSource = "answer-none" | "rail";

/** The still-editable answer for the question currently on screen. */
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

/** The calculation result payload the results views consume. */
export interface QuizResults {
  matches: DenominationMatch[];
  familyMatches: RankedFamily[];
  userCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
}

export interface QuizState {
  view: QuizView;
  mode: QuizMode | null;
  questions: Question[];
  currentQuestionIndex: number;
  answers: Record<string, UserResponse>;
  draft: QuizDraft;
  results: QuizResults;
  /** How many answers produced the displayed results. */
  answeredCount: number;
  /**
   * Whether the displayed results are the copy written to this browser's
   * storage. The results-leave dialog offers to keep or delete saved results
   * only when they really are saved -- a failed write, or a dev/mod result
   * that was never meant to be stored, must not be described as saved.
   */
  resultsSaved: boolean;
  /** True once the saved quiz state has been read on mount. */
  hydrated: boolean;
}

export type QuizAction =
  | { type: "hydrate"; results: SavedQuizResults | null; progress: SavedQuizProgress | null }
  | { type: "startInstructions"; mode: QuizMode }
  | { type: "questionsLoaded"; questions: Question[] }
  | { type: "startQuiz" }
  | { type: "toggleAnswer"; answerId: string }
  | { type: "enableMultiSelect" }
  | { type: "disableMultiSelect" }
  | { type: "silenceClick"; silenceType: SilenceType; source?: SilenceSource }
  | { type: "clearSilence" }
  | { type: "toggleInfo"; answerId: string }
  | { type: "setCertainty"; value: number }
  | { type: "setTolerance"; value: number }
  | { type: "next" }
  | { type: "back" }
  | { type: "replaceAnswers"; answers: Record<string, UserResponse> }
  | { type: "calculationStarted" }
  | {
      type: "calculationSucceeded";
      data: CalculateResponse;
      answeredCount?: number;
      /** True when the caller managed to store the result. */
      saved?: boolean;
    }
  | { type: "markResultsSaved" }
  | { type: "backToQuiz" }
  | { type: "reviewStarted" }
  | { type: "backToResults" }
  | { type: "restart" };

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

export function emptyResults(): QuizResults {
  return {
    matches: [],
    familyMatches: [],
    userCoords: {},
    userTolerance: 50,
    userCertainty: 50,
    userLabels: [],
  };
}

export function initialQuizState(): QuizState {
  return {
    view: "mode-select",
    mode: null,
    questions: [],
    currentQuestionIndex: 0,
    answers: {},
    draft: emptyDraft(),
    results: emptyResults(),
    answeredCount: 0,
    resultsSaved: false,
    hydrated: false,
  };
}

/** The draft for a question answered earlier in this quiz or restored from storage. */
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

/** The draft the question at `index` should show, given the answers stored so far. */
export function draftForCurrent(
  answers: Record<string, UserResponse>,
  questions: Question[],
  index: number,
): QuizDraft {
  const question = questionAt(questions, index);
  const savedAnswer = question ? answers[question.id] : undefined;
  return savedAnswer ? draftFromSavedAnswer(savedAnswer) : emptyDraft();
}

/**
 * The draft a saved round should reopen with.
 *
 * A saved draft is the answer the reader was still editing and takes priority
 * over the committed answer for the same question. It is used only when it
 * belongs to the question at the saved index and picks answers that question
 * actually has; otherwise (older payloads, a hand-edited or stale draft) the
 * committed answer is rebuilt as the draft.
 */
function draftForSavedProgress(progress: SavedQuizProgress): QuizDraft {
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

/** The `UserResponse` the current draft becomes when the question is committed. */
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

/** Commit the current draft for `questionId` into the answer map. */
export function recordAnswer(
  answers: Record<string, UserResponse>,
  questionId: string,
  draft: QuizDraft,
): Record<string, UserResponse> {
  return { ...answers, [questionId]: answerFromDraft(questionId, draft) };
}

function resultsFromSaved(saved: SavedQuizResults): QuizResults {
  return {
    matches: saved.matches,
    familyMatches: saved.familyMatches,
    userCoords: saved.userDimCoords,
    userTolerance: saved.userTolerance,
    userCertainty: saved.userCertainty,
    userLabels: saved.userLabels,
  };
}

/** Undo an active silence choice: neutral sliders, no selections, no open panel. */
function clearedSilenceDraft(draft: QuizDraft): QuizDraft {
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

export function quizReducer(state: QuizState, action: QuizAction): QuizState {
  switch (action.type) {
    case "hydrate": {
      if (action.results) {
        return {
          ...initialQuizState(),
          hydrated: true,
          view: "results",
          mode: action.results.selectedMode,
          answeredCount: action.results.answeredCount,
          answers: action.results.userAnswers,
          results: resultsFromSaved(action.results),
          resultsSaved: true,
        };
      }
      if (action.progress) {
        return {
          ...initialQuizState(),
          hydrated: true,
          view: "quiz",
          mode: action.progress.selectedMode,
          questions: action.progress.questions,
          answers: action.progress.userAnswers,
          currentQuestionIndex: action.progress.currentQuestionIndex,
          draft: draftForSavedProgress(action.progress),
        };
      }
      return { ...state, hydrated: true };
    }

    case "startInstructions":
      return { ...state, mode: action.mode, view: "instructions" };

    case "questionsLoaded":
      return { ...state, questions: action.questions };

    case "startQuiz":
      return {
        ...state,
        view: "quiz",
        draft: draftForCurrent(state.answers, state.questions, state.currentQuestionIndex),
      };

    case "toggleAnswer": {
      // Any pick clears a silence choice; the slider values stay until the
      // single-answer pick below resets them.
      const base: QuizDraft = {
        ...state.draft,
        isSilenceSelected: false,
        silenceType: null,
        silenceSource: null,
      };
      if (!base.multiSelectEnabled) {
        return { ...state, draft: { ...base, selectedAnswers: [action.answerId], certainty: 2, tolerance: 2 } };
      }
      const alreadySelected = base.selectedAnswers.includes(action.answerId);
      if (!alreadySelected && base.selectedAnswers.length >= MAX_MULTI_SELECT) return state;
      const selectedAnswers = alreadySelected
        ? base.selectedAnswers.filter((id) => id !== action.answerId)
        : [...base.selectedAnswers, action.answerId];
      return {
        ...state,
        draft: {
          ...base,
          selectedAnswers,
          ...(selectedAnswers.length === 0 ? { certainty: 2, tolerance: 2 } : {}),
        },
      };
    }

    case "enableMultiSelect": {
      // Silence and multi-select are mutually exclusive.
      const draft = state.draft.isSilenceSelected ? clearedSilenceDraft(state.draft) : state.draft;
      return { ...state, draft: { ...draft, multiSelectEnabled: true } };
    }

    case "disableMultiSelect":
      return {
        ...state,
        draft: {
          ...state.draft,
          multiSelectEnabled: false,
          selectedAnswers: state.draft.selectedAnswers.slice(0, 1),
        },
      };

    case "silenceClick": {
      const { silenceType } = action;
      const source = action.source ?? "rail";
      const { draft } = state;
      if (draft.isSilenceSelected && draft.silenceType === silenceType && draft.silenceSource === source) {
        return {
          ...state,
          draft: {
            ...draft,
            multiSelectEnabled: false,
            selectedAnswers: [],
            isSilenceSelected: false,
            silenceType: null,
            silenceSource: null,
            certainty: 2,
            tolerance: 2,
          },
        };
      }
      return {
        ...state,
        draft: {
          ...draft,
          multiSelectEnabled: false,
          selectedAnswers: [],
          expandedInfo: null,
          isSilenceSelected: true,
          silenceType,
          silenceSource: source,
          certainty: silenceType === "apathetic" ? 0 : 3,
          tolerance: silenceType === "apathetic" ? 2 : 1,
        },
      };
    }

    case "clearSilence":
      return { ...state, draft: clearedSilenceDraft(state.draft) };

    case "toggleInfo":
      return {
        ...state,
        draft: {
          ...state.draft,
          expandedInfo: state.draft.expandedInfo === action.answerId ? null : action.answerId,
        },
      };

    case "setCertainty":
      return { ...state, draft: { ...state.draft, certainty: action.value } };

    case "setTolerance":
      return { ...state, draft: { ...state.draft, tolerance: action.value } };

    case "next": {
      const currentQuestion = questionAt(state.questions, state.currentQuestionIndex);
      if (!currentQuestion) return state;
      const answers = recordAnswer(state.answers, currentQuestion.id, state.draft);
      if (state.currentQuestionIndex >= state.questions.length - 1) {
        // The last answer stays on screen while the calculation runs.
        return { ...state, answers };
      }
      const nextIndex = state.currentQuestionIndex + 1;
      return {
        ...state,
        answers,
        currentQuestionIndex: nextIndex,
        draft: draftForCurrent(answers, state.questions, nextIndex),
      };
    }

    case "back": {
      if (state.currentQuestionIndex <= 0) return state;
      const previousIndex = state.currentQuestionIndex - 1;
      return {
        ...state,
        currentQuestionIndex: previousIndex,
        draft: draftForCurrent(state.answers, state.questions, previousIndex),
      };
    }

    case "replaceAnswers":
      return { ...state, answers: action.answers };

    case "calculationStarted":
      return { ...state, view: "results" };

    case "calculationSucceeded": {
      const { data } = action;
      return {
        ...state,
        view: "results",
        results: {
          matches: data.matches,
          familyMatches: data.familyMatches ?? [],
          userCoords: data.userDimCoords,
          userTolerance: data.userTolerance,
          userCertainty: data.userCertainty,
          userLabels: data.userLabels,
        },
        answeredCount: action.answeredCount ?? state.answeredCount,
        resultsSaved: action.saved === true,
      };
    }

    case "markResultsSaved":
      return state.view === "results" ? { ...state, resultsSaved: true } : state;

    case "backToQuiz":
      return {
        ...state,
        view: "quiz",
        // "Back to quiz" is the recovery path after a failed calculation. It
        // invalidates the result copy in memory; the stored result is removed
        // by the caller.
        resultsSaved: false,
        // Results can be returned from with "Back to quiz"; the draft must match
        // the answer already stored for the question on screen.
        draft: draftForCurrent(state.answers, state.questions, state.currentQuestionIndex),
      };

    case "reviewStarted":
      return {
        ...state,
        view: "review",
      };

    case "backToResults":
      return {
        ...state,
        view: "results",
      };

    case "restart":
      return {
        ...initialQuizState(),
        hydrated: state.hydrated,
        // The mode picker and the stats counter survive a restart, as they did
        // when the controller owned these resets.
        mode: state.mode,
        answeredCount: state.answeredCount,
      };

    default:
      return state;
  }
}
