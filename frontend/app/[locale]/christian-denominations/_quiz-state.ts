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
import {
  clearedSilenceDraft,
  draftForCurrent,
  draftForSavedProgress,
  emptyDraft,
  recordAnswer,
  type QuizDraft,
  type SilenceSource,
  type SilenceType,
} from "./_quiz-draft.ts";
export {
  answerFromDraft,
  draftForCurrent,
  draftFromSavedAnswer,
  emptyDraft,
  recordAnswer,
  type QuizDraft,
  type SilenceSource,
  type SilenceType,
} from "./_quiz-draft.ts";
export type QuizView = "mode-select" | "instructions" | "quiz" | "results" | "review";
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
  answeredCount: number;
  resultsSaved: boolean;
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
      saved?: boolean;
    }
  | { type: "markResultsSaved" }
  | { type: "backToQuiz" }
  | { type: "reviewStarted" }
  | { type: "backToResults" }
  | { type: "restart" };
function questionAt(questions: Question[], index: number): Question | undefined {
  return index >= 0 && index < questions.length ? questions[index] : undefined;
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
        resultsSaved: false,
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
        mode: state.mode,
        answeredCount: state.answeredCount,
      };
    default:
      return state;
  }
}
