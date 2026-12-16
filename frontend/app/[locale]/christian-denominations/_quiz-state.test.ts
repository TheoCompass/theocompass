import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyDraft,
  initialQuizState,
  quizReducer,
  type QuizAction,
  type QuizState,
} from "./_quiz-state.ts";
import type { CalculateResponse, Question, UserResponse } from "./_types";
import type { SavedQuizProgress, SavedQuizResults } from "./_storage";

const q1: Question = {
  id: "q1",
  category: "authority",
  question: "Where does authority lie?",
  answers: [
    { id: "a1", text: "In Scripture", desc: "Sola scriptura" },
    { id: "a2", text: "In tradition", desc: "Sacred tradition" },
    { id: "a3", text: "In reason", desc: "Sola ratio" },
    { id: "a4", text: "In experience", desc: "Affectus" },
  ],
};

const q2: Question = {
  id: "q2",
  category: "salvation",
  question: "How is salvation received?",
  answers: [
    { id: "b1", text: "By grace", desc: "Sola gratia" },
    { id: "b2", text: "By works", desc: "Opera" },
  ],
};

const q3: Question = {
  id: "q3",
  category: "scripture",
  question: "What is Scripture?",
  answers: [{ id: "c1", text: "Inspired", desc: "Theopneustos" }],
};

function answerFor(questionId: string, overrides: Partial<UserResponse> = {}): UserResponse {
  return {
    questionId,
    answerId: "a1",
    answerIds: ["a1"],
    certainty: 2,
    tolerance: 2,
    isSilence: false,
    ...overrides,
  };
}

function hydrate(): QuizState {
  return quizReducer(initialQuizState(), { type: "hydrate", results: null, progress: null });
}

function begin(questions: Question[] = [q1, q2]): QuizState {
  return quizReducer(
    quizReducer(quizReducer(hydrate(), { type: "startInstructions", mode: "standard" }), {
      type: "questionsLoaded",
      questions,
    }),
    { type: "startQuiz" },
  );
}

function run(state: QuizState, ...actions: QuizAction[]): QuizState {
  return actions.reduce(quizReducer, state);
}

function savedProgress(overrides: Partial<SavedQuizProgress> = {}): SavedQuizProgress {
  return {
    questions: [q1, q2],
    userAnswers: {},
    currentQuestionIndex: 0,
    selectedMode: "standard",
    ...overrides,
  };
}

function savedResults(overrides: Partial<SavedQuizResults> = {}): SavedQuizResults {
  return {
    matches: [{ id: "catholic", name: "Catholic", family: "Catholic", matchPercentage: 70 }],
    familyMatches: [{ family: "Catholic", matchPercentage: 71 }],
    userDimCoords: { authority: 2 },
    userTolerance: 60,
    userCertainty: 70,
    userLabels: [{ label: "In Scripture", category: "authority", certainty: 2, tolerance: 2, questionId: "q1" }],
    selectedMode: "deep",
    answeredCount: 12,
    userAnswers: {},
    ...overrides,
  };
}

function calculateResponse(overrides: Partial<CalculateResponse> = {}): CalculateResponse {
  return {
    status: "success",
    matches: [{ id: "lutheran", name: "Lutheran", family: "Protestant", matchPercentage: 80 }],
    familyMatches: [{ family: "Protestant", matchPercentage: 81 }],
    userDimCoords: { authority: 3 },
    userTolerance: 55,
    userCertainty: 65,
    userLabels: [{ label: "By grace", category: "salvation", certainty: 2, tolerance: 2, questionId: "q2" }],
    ...overrides,
  };
}

test("the initial state is the mode picker with an empty draft and results", () => {
  const state = initialQuizState();
  assert.equal(state.view, "mode-select");
  assert.equal(state.mode, null);
  assert.deepEqual(state.questions, []);
  assert.equal(state.currentQuestionIndex, 0);
  assert.deepEqual(state.answers, {});
  assert.deepEqual(state.draft, emptyDraft());
  assert.equal(state.draft.certainty, 2);
  assert.equal(state.draft.tolerance, 2);
  assert.deepEqual(state.results, {
    matches: [],
    familyMatches: [],
    userCoords: {},
    userTolerance: 50,
    userCertainty: 50,
    userLabels: [],
  });
  assert.equal(state.answeredCount, 0);
  assert.equal(state.resultsSaved, false);
  assert.equal(state.hydrated, false);
});

test("hydrating with nothing stored only marks the state hydrated", () => {
  const state = quizReducer(initialQuizState(), { type: "hydrate", results: null, progress: null });
  assert.equal(state.hydrated, true);
  assert.equal(state.view, "mode-select");
  assert.deepEqual(state.questions, []);
});

test("saved results win over saved progress and restore the results screen", () => {
  const state = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: savedResults(),
    progress: savedProgress(),
  });
  assert.equal(state.hydrated, true);
  assert.equal(state.view, "results");
  assert.equal(state.mode, "deep");
  assert.equal(state.answeredCount, 12);
  assert.equal(state.resultsSaved, true);
  assert.equal(state.results.matches[0].id, "catholic");
  assert.equal(state.results.familyMatches[0].family, "Catholic");
  assert.deepEqual(state.results.userCoords, { authority: 2 });
  assert.equal(state.results.userTolerance, 60);
  assert.equal(state.results.userCertainty, 70);
  assert.equal(state.results.userLabels.length, 1);
  assert.deepEqual(state.questions, []);
  assert.deepEqual(state.answers, {});
});

test("saved progress restores the quiz and the draft of the current question", () => {
  const state = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      userAnswers: {
        q1: answerFor("q1", { answerId: "a1", answerIds: ["a1", "a3"], certainty: 80, tolerance: 40 }),
        q2: answerFor("q2", { answerId: "b2", answerIds: ["b2"], certainty: 60, tolerance: 70 }),
      },
      currentQuestionIndex: 1,
    }),
  });
  assert.equal(state.view, "quiz");
  assert.equal(state.mode, "standard");
  assert.equal(state.hydrated, true);
  assert.equal(state.resultsSaved, false);
  assert.equal(state.questions.length, 2);
  assert.equal(state.currentQuestionIndex, 1);
  assert.equal(state.answers.q1.answerId, "a1");
  assert.deepEqual(state.draft.selectedAnswers, ["b2"]);
  assert.equal(state.draft.multiSelectEnabled, false);
  assert.equal(state.draft.certainty, 60);
  assert.equal(state.draft.tolerance, 70);
  assert.equal(state.draft.isSilenceSelected, false);
});

test("saved results restore their answers, so Back to quiz can reopen them", () => {
  const state = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: savedResults({
      userAnswers: { q1: answerFor("q1", { answerId: "a1", answerIds: ["a1"], certainty: 80 }) },
    }),
    progress: savedProgress(),
  });
  assert.equal(state.view, "results");
  assert.equal(state.answers.q1.answerId, "a1");
  assert.equal(state.answers.q1.certainty, 80);

  // A result restored from storage carries no question list; once it is
  // loaded, backToQuiz must land on the question with its answer as the draft.
  const reviewing = quizReducer(
    quizReducer(state, { type: "questionsLoaded", questions: [q1, q2] }),
    { type: "backToQuiz" },
  );
  assert.equal(reviewing.view, "quiz");
  assert.equal(reviewing.resultsSaved, false);
  assert.deepEqual(reviewing.draft.selectedAnswers, ["a1"]);
  assert.equal(reviewing.draft.certainty, 80);
});

test("restored multi-select answers reopen with multi-select on", () => {
  const state = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      userAnswers: { q1: answerFor("q1", { answerIds: ["a2", "a4"], answerId: "a2" }) },
    }),
  });
  assert.deepEqual(state.draft.selectedAnswers, ["a2", "a4"]);
  assert.equal(state.draft.multiSelectEnabled, true);
});

test("a restored silence answer lights its source and legacy silence defaults to the rail", () => {
  const explicit = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      userAnswers: {
        q1: answerFor("q1", {
          answerId: "silence_hostile",
          answerIds: [],
          isSilence: true,
          silenceType: "hostile",
          silenceSource: "answer-none",
          certainty: 3,
          tolerance: 1,
        }),
      },
    }),
  });
  assert.equal(explicit.draft.isSilenceSelected, true);
  assert.equal(explicit.draft.silenceType, "hostile");
  assert.equal(explicit.draft.silenceSource, "answer-none");
  assert.deepEqual(explicit.draft.selectedAnswers, []);
  assert.equal(explicit.draft.certainty, 3);
  assert.equal(explicit.draft.tolerance, 1);

  const legacy = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      userAnswers: {
        q1: answerFor("q1", {
          answerId: "silence_apathetic",
          answerIds: [],
          isSilence: true,
          certainty: 0,
          tolerance: 2,
        }),
      },
    }),
  });
  assert.equal(legacy.draft.isSilenceSelected, true);
  assert.equal(legacy.draft.silenceType, "apathetic");
  assert.equal(legacy.draft.silenceSource, "rail");
});

test("hydrating prefers the saved draft over the committed answer for the current question", () => {
  const state = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      userAnswers: { q1: answerFor("q1", { answerId: "a1", answerIds: ["a1"], certainty: 2, tolerance: 2 }) },
      draft: {
        questionId: "q1",
        draft: { ...emptyDraft(), selectedAnswers: ["a3"], certainty: 4, tolerance: 1 },
      },
    }),
  });
  assert.equal(state.view, "quiz");
  assert.deepEqual(state.draft.selectedAnswers, ["a3"]);
  assert.equal(state.draft.certainty, 4);
  assert.equal(state.draft.tolerance, 1);
  // The committed answer stays untouched until "Next" records the draft.
  assert.equal(state.answers.q1.answerId, "a1");
});

test("a saved draft only restores against the question it was written for", () => {
  const wrongQuestion = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      userAnswers: { q1: answerFor("q1", { answerId: "a2", answerIds: ["a2"] }) },
      draft: { questionId: "q2", draft: { ...emptyDraft(), selectedAnswers: ["b1"] } },
    }),
  });
  assert.deepEqual(wrongQuestion.draft.selectedAnswers, ["a2"]);

  const wrongOptions = quizReducer(initialQuizState(), {
    type: "hydrate",
    results: null,
    progress: savedProgress({
      draft: { questionId: "q1", draft: { ...emptyDraft(), selectedAnswers: ["b1"] } },
    }),
  });
  assert.deepEqual(wrongOptions.draft.selectedAnswers, []);
});

test("startInstructions records the mode before the questions arrive", () => {
  const state = quizReducer(hydrate(), { type: "startInstructions", mode: "quick" });
  assert.equal(state.view, "instructions");
  assert.equal(state.mode, "quick");
  assert.equal(state.hydrated, true);
});

test("questionsLoaded stores the fetched question list", () => {
  const state = quizReducer(hydrate(), { type: "questionsLoaded", questions: [q1, q2] });
  assert.deepEqual(state.questions.map((q) => q.id), ["q1", "q2"]);
  assert.equal(state.view, "mode-select");
});

test("startQuiz opens the quiz with an empty draft when the question was not answered", () => {
  let state = run(hydrate(), { type: "startInstructions", mode: "standard" }, { type: "questionsLoaded", questions: [q1, q2] }, { type: "startQuiz" });
  assert.equal(state.view, "quiz");
  assert.deepEqual(state.draft, emptyDraft());

  state = quizReducer(state, { type: "toggleAnswer", answerId: "a3" });
  state = quizReducer(state, { type: "setCertainty", value: 90 });
  // Returning to the quiz after reviewing results restores the stored answer, not the edited draft.
  state = quizReducer(state, { type: "startQuiz" });
  assert.equal(state.view, "quiz");
  // Nothing was committed yet, so there is no stored answer to restore.
  assert.deepEqual(state.draft, emptyDraft());
});

test("startQuiz restores the stored answer for the question on screen", () => {
  const state = quizReducer(
    {
      ...begin(),
      answers: { q1: answerFor("q1", { answerIds: ["a2", "a4"], answerId: "a2", certainty: 80, tolerance: 40 }) },
      draft: emptyDraft(),
    },
    { type: "startQuiz" },
  );
  assert.deepEqual(state.draft.selectedAnswers, ["a2", "a4"]);
  assert.equal(state.draft.multiSelectEnabled, true);
  assert.equal(state.draft.certainty, 80);
  assert.equal(state.draft.tolerance, 40);
});

test("a single pick clears silence and resets the sliders", () => {
  let state = begin();
  state = quizReducer(state, { type: "silenceClick", silenceType: "hostile", source: "answer-none" });
  state = quizReducer(state, { type: "toggleAnswer", answerId: "a2" });
  assert.deepEqual(state.draft.selectedAnswers, ["a2"]);
  assert.equal(state.draft.isSilenceSelected, false);
  assert.equal(state.draft.silenceType, null);
  assert.equal(state.draft.silenceSource, null);
  assert.equal(state.draft.certainty, 2);
  assert.equal(state.draft.tolerance, 2);
});

test("another pick replaces the single selection", () => {
  let state = begin();
  state = run(state, { type: "toggleAnswer", answerId: "a1" }, { type: "setCertainty", value: 90 }, { type: "toggleAnswer", answerId: "a2" });
  assert.deepEqual(state.draft.selectedAnswers, ["a2"]);
  assert.equal(state.draft.certainty, 2);
});

test("multi-select accumulates up to the cap and ignores further picks", () => {
  let state = begin();
  state = run(
    state,
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a1" },
    { type: "toggleAnswer", answerId: "a2" },
    { type: "toggleAnswer", answerId: "a3" },
  );
  assert.deepEqual(state.draft.selectedAnswers, ["a1", "a2", "a3"]);
  assert.equal(state.draft.multiSelectEnabled, true);

  const atCap = quizReducer(state, { type: "toggleAnswer", answerId: "a4" });
  assert.deepEqual(atCap.draft.selectedAnswers, ["a1", "a2", "a3"]);
  assert.equal(atCap.draft.multiSelectEnabled, true);
});

test("deselecting the last multi-select answer resets the sliders", () => {
  let state = begin();
  state = run(
    state,
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a1" },
    { type: "setCertainty", value: 90 },
    { type: "setTolerance", value: 10 },
    { type: "toggleAnswer", answerId: "a1" },
  );
  assert.deepEqual(state.draft.selectedAnswers, []);
  assert.equal(state.draft.certainty, 2);
  assert.equal(state.draft.tolerance, 2);
  assert.equal(state.draft.multiSelectEnabled, true);
});

test("turning multi-select off collapses the selection to the first pick", () => {
  let state = begin();
  state = run(
    state,
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a2" },
    { type: "toggleAnswer", answerId: "a3" },
    { type: "disableMultiSelect" },
  );
  assert.deepEqual(state.draft.selectedAnswers, ["a2"]);
  assert.equal(state.draft.multiSelectEnabled, false);
});

test("enabling multi-select clears an active silence choice back to the neutral sliders", () => {
  let state = run(begin(), { type: "silenceClick", silenceType: "hostile" });
  // A details panel opened after the silence choice is closed by the clear.
  state = run(state, { type: "toggleInfo", answerId: "a1" });
  assert.equal(state.draft.expandedInfo, "a1");
  state = quizReducer(state, { type: "enableMultiSelect" });
  assert.equal(state.draft.isSilenceSelected, false);
  assert.equal(state.draft.silenceType, null);
  assert.equal(state.draft.silenceSource, null);
  assert.deepEqual(state.draft.selectedAnswers, []);
  assert.equal(state.draft.multiSelectEnabled, true);
  // handleEnableMultiSelect called handleClearSilence, which reset the sliders.
  assert.equal(state.draft.expandedInfo, null);
  assert.equal(state.draft.certainty, 2);
  assert.equal(state.draft.tolerance, 2);
});

test("a hostile silence choice clears affirmations, closes details and sets its sliders", () => {
  const state = run(
    begin(),
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a1" },
    { type: "toggleInfo", answerId: "a1" },
    { type: "silenceClick", silenceType: "hostile" },
  );
  assert.equal(state.draft.isSilenceSelected, true);
  assert.equal(state.draft.silenceType, "hostile");
  assert.equal(state.draft.silenceSource, "rail");
  assert.deepEqual(state.draft.selectedAnswers, []);
  assert.equal(state.draft.expandedInfo, null);
  assert.equal(state.draft.multiSelectEnabled, false);
  assert.equal(state.draft.certainty, 3);
  assert.equal(state.draft.tolerance, 1);
});

test("an apathetic silence choice sets certainty 0 and tolerance 2", () => {
  const state = run(begin(), { type: "silenceClick", silenceType: "apathetic", source: "answer-none" });
  assert.equal(state.draft.isSilenceSelected, true);
  assert.equal(state.draft.silenceSource, "answer-none");
  assert.equal(state.draft.certainty, 0);
  assert.equal(state.draft.tolerance, 2);
});

test("clicking the same silence control again turns it off and resets the sliders", () => {
  let state = run(begin(), { type: "silenceClick", silenceType: "hostile" });
  state = quizReducer(state, { type: "silenceClick", silenceType: "hostile" });
  assert.equal(state.draft.isSilenceSelected, false);
  assert.equal(state.draft.silenceType, null);
  assert.equal(state.draft.silenceSource, null);
  assert.equal(state.draft.certainty, 2);
  assert.equal(state.draft.tolerance, 2);
});

test("clicking a different silence control replaces the previous one", () => {
  let state = run(begin(), { type: "silenceClick", silenceType: "hostile" });
  state = quizReducer(state, { type: "silenceClick", silenceType: "apathetic", source: "answer-none" });
  assert.equal(state.draft.isSilenceSelected, true);
  assert.equal(state.draft.silenceType, "apathetic");
  assert.equal(state.draft.silenceSource, "answer-none");
  assert.equal(state.draft.certainty, 0);
  assert.equal(state.draft.tolerance, 2);
});

test("clearSilence returns the draft to neutral and leaves multi-select alone", () => {
  let state = run(
    begin(),
    { type: "enableMultiSelect" },
    { type: "silenceClick", silenceType: "hostile" },
  );
  assert.equal(state.draft.multiSelectEnabled, false);
  state = run(state, { type: "enableMultiSelect" }, { type: "silenceClick", silenceType: "hostile" });
  state = quizReducer(state, { type: "clearSilence" });
  assert.deepEqual(state.draft.selectedAnswers, []);
  assert.equal(state.draft.expandedInfo, null);
  assert.equal(state.draft.isSilenceSelected, false);
  assert.equal(state.draft.silenceType, null);
  assert.equal(state.draft.silenceSource, null);
  assert.equal(state.draft.certainty, 2);
  assert.equal(state.draft.tolerance, 2);
  assert.equal(state.draft.multiSelectEnabled, false);
});

test("toggleInfo opens one panel and closes it on a second click", () => {
  let state = quizReducer(begin(), { type: "toggleInfo", answerId: "a1" });
  assert.equal(state.draft.expandedInfo, "a1");
  state = quizReducer(state, { type: "toggleInfo", answerId: "a2" });
  assert.equal(state.draft.expandedInfo, "a2");
  state = quizReducer(state, { type: "toggleInfo", answerId: "a2" });
  assert.equal(state.draft.expandedInfo, null);
});

test("setCertainty and setTolerance only change their own value", () => {
  let state = quizReducer(begin(), { type: "setCertainty", value: 99 });
  state = quizReducer(state, { type: "setTolerance", value: 40 });
  assert.equal(state.draft.certainty, 99);
  assert.equal(state.draft.tolerance, 40);
});

test("next commits the multi-select answer and restores the draft of the following question", () => {
  const state = run(
    {
      ...begin(),
      answers: { q2: answerFor("q2", { answerId: "b2", answerIds: ["b2"], certainty: 40, tolerance: 30 }) },
    },
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a1" },
    { type: "toggleAnswer", answerId: "a3" },
    { type: "setCertainty", value: 80 },
    { type: "setTolerance", value: 20 },
    { type: "next" },
  );
  assert.equal(state.currentQuestionIndex, 1);
  assert.deepEqual(state.answers.q1, {
    questionId: "q1",
    answerId: "a1",
    answerIds: ["a1", "a3"],
    certainty: 80,
    tolerance: 20,
    isSilence: false,
    silenceType: undefined,
    silenceSource: undefined,
  });
  assert.deepEqual(state.draft.selectedAnswers, ["b2"]);
  assert.equal(state.draft.certainty, 40);
  assert.equal(state.draft.tolerance, 30);
  assert.equal(state.view, "quiz");
});

test("next on an unanswered question commits a skipped answer and clears the next draft", () => {
  const state = run(begin(), { type: "setCertainty", value: 90 }, { type: "next" });
  assert.equal(state.answers.q1.answerId, "skipped");
  assert.deepEqual(state.answers.q1.answerIds, []);
  assert.equal(state.answers.q1.certainty, 90);
  assert.equal(state.answers.q1.isSilence, false);
  assert.deepEqual(state.draft, emptyDraft());
});

test("next records a silence answer with its source and leaves the last question on screen", () => {
  const state = run(
    begin(),
    { type: "toggleAnswer", answerId: "a1" },
    { type: "next" },
    { type: "silenceClick", silenceType: "hostile", source: "answer-none" },
    { type: "next" },
  );
  assert.equal(state.currentQuestionIndex, 1);
  assert.deepEqual(state.answers.q2, {
    questionId: "q2",
    answerId: "silence_hostile",
    answerIds: [],
    certainty: 3,
    tolerance: 1,
    isSilence: true,
    silenceType: "hostile",
    silenceSource: "answer-none",
  });
  assert.equal(state.view, "quiz");
  // The last answer stays in the draft until the calculation replaces the view.
  assert.equal(state.draft.isSilenceSelected, true);
});

test("back moves to the previous question and restores its committed answer", () => {
  const state = run(
    begin(),
    { type: "toggleAnswer", answerId: "a2" },
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a3" },
    { type: "setCertainty", value: 80 },
    { type: "next" },
    { type: "back" },
  );
  assert.equal(state.currentQuestionIndex, 0);
  assert.deepEqual(state.draft.selectedAnswers, ["a2", "a3"]);
  assert.equal(state.draft.multiSelectEnabled, true);
  assert.equal(state.draft.certainty, 80);
  assert.equal(state.questions.length, 2);
});

test("back on the first question does nothing", () => {
  const state = run(begin(), { type: "toggleAnswer", answerId: "a1" });
  assert.equal(quizReducer(state, { type: "back" }), state);
});

test("replaceAnswers swaps the answer map without touching the draft", () => {
  let state = run(begin(), { type: "toggleAnswer", answerId: "a1" });
  const draft = state.draft;
  state = quizReducer(state, { type: "replaceAnswers", answers: { q1: answerFor("q1", { answerId: "a4" }) } });
  assert.equal(state.answers.q1.answerId, "a4");
  assert.deepEqual(state.draft, draft);
});

test("calculationStarted moves to the results screen while the calculation runs", () => {
  const state = quizReducer(begin(), { type: "calculationStarted" });
  assert.equal(state.view, "results");
  assert.equal(state.results.matches.length, 0);
});

test("backToQuiz returns to the question and restores the draft from its committed answer", () => {
  const answered = run(
    begin([q1]),
    { type: "enableMultiSelect" },
    { type: "toggleAnswer", answerId: "a1" },
    { type: "toggleAnswer", answerId: "a2" },
    { type: "setCertainty", value: 80 },
    { type: "next" },
    { type: "calculationStarted" },
  );
  assert.equal(answered.view, "results");
  assert.equal(answered.currentQuestionIndex, 0);

  // A stale draft is discarded in favour of the answer actually stored for the
  // question on screen, which is what the old sync effect did on view changes.
  const state = quizReducer(
    { ...answered, draft: emptyDraft(), resultsSaved: true },
    { type: "backToQuiz" },
  );
  assert.equal(state.view, "quiz");
  assert.equal(state.resultsSaved, false);
  assert.equal(state.currentQuestionIndex, 0);
  assert.deepEqual(state.draft.selectedAnswers, ["a1", "a2"]);
  assert.equal(state.draft.multiSelectEnabled, true);
  assert.equal(state.draft.certainty, 80);
});

test("reviewStarted keeps results saved, and backToResults returns to them unchanged", () => {
  const answered = run(
    begin([q1]),
    { type: "toggleAnswer", answerId: "a1" },
    { type: "next" },
    { type: "calculationStarted" },
  );
  const results = quizReducer(answered, {
    type: "calculationSucceeded",
    data: calculateResponse(),
    answeredCount: 1,
    saved: true,
  });
  const reviewing = quizReducer(results, { type: "reviewStarted" });
  assert.equal(reviewing.view, "review");
  assert.equal(reviewing.resultsSaved, true);
  assert.equal(reviewing.answeredCount, 1);
  assert.deepEqual(reviewing.answers, results.answers);
  assert.deepEqual(reviewing.results, results.results);
  assert.deepEqual(reviewing.questions, results.questions);

  const back = quizReducer(reviewing, { type: "backToResults" });
  assert.equal(back.view, "results");
  assert.equal(back.resultsSaved, true);
  assert.deepEqual(back.results, results.results);
});

test("calculationSucceeded stores the normalized payload and the answered count", () => {
  const state = quizReducer(
    { ...begin(), view: "results", answeredCount: 3 },
    { type: "calculationSucceeded", data: calculateResponse(), answeredCount: 2 },
  );
  assert.equal(state.view, "results");
  assert.equal(state.answeredCount, 2);
  assert.equal(state.resultsSaved, false);
  assert.equal(state.results.matches[0].id, "lutheran");
  assert.deepEqual(state.results.familyMatches, [{ family: "Protestant", matchPercentage: 81 }]);
  assert.deepEqual(state.results.userCoords, { authority: 3 });
  assert.equal(state.results.userTolerance, 55);
  assert.equal(state.results.userCertainty, 65);
  assert.equal(state.results.userLabels[0].questionId, "q2");
});

test("calculationSucceeded without a count keeps the previous one and defaults a missing family list", () => {
  const data = calculateResponse();
  delete data.familyMatches;
  const state = quizReducer(
    { ...begin(), answeredCount: 7 },
    { type: "calculationSucceeded", data },
  );
  assert.equal(state.answeredCount, 7);
  assert.deepEqual(state.results.familyMatches, []);
});

test("calculationSucceeded records whether the result was saved, and defaults to not saved", () => {
  const saved = quizReducer(begin(), {
    type: "calculationSucceeded",
    data: calculateResponse(),
    answeredCount: 2,
    saved: true,
  });
  assert.equal(saved.resultsSaved, true);

  const notSaved = quizReducer(saved, {
    type: "calculationSucceeded",
    data: calculateResponse(),
    answeredCount: 2,
    saved: false,
  });
  assert.equal(notSaved.resultsSaved, false);
});

test("markResultsSaved only flips the flag while the results view is showing", () => {
  const unsaved = quizReducer(begin(), {
    type: "calculationSucceeded",
    data: calculateResponse(),
    answeredCount: 2,
    saved: false,
  });
  assert.equal(unsaved.resultsSaved, false);
  assert.equal(quizReducer(unsaved, { type: "markResultsSaved" }).resultsSaved, true);
  assert.equal(quizReducer(begin(), { type: "markResultsSaved" }).resultsSaved, false);
});

test("restart clears the round but keeps mode, answered count and hydration", () => {
  let state = run(
    hydrate(),
    { type: "startInstructions", mode: "deep" },
    { type: "questionsLoaded", questions: [q1, q2] },
    { type: "startQuiz" },
    { type: "toggleAnswer", answerId: "a1" },
    { type: "enableMultiSelect" },
    { type: "next" },
  );
  state = quizReducer(state, { type: "calculationStarted" });
  state = quizReducer(state, {
    type: "calculationSucceeded",
    data: calculateResponse(),
    answeredCount: 2,
    saved: true,
  });
  assert.equal(state.resultsSaved, true);
  state = quizReducer(state, { type: "restart" });

  assert.equal(state.view, "mode-select");
  assert.equal(state.mode, "deep");
  assert.equal(state.answeredCount, 2);
  assert.equal(state.resultsSaved, false);
  assert.equal(state.hydrated, true);
  assert.deepEqual(state.questions, []);
  assert.deepEqual(state.answers, {});
  assert.equal(state.currentQuestionIndex, 0);
  assert.deepEqual(state.draft, emptyDraft());
  assert.deepEqual(state.results, {
    matches: [],
    familyMatches: [],
    userCoords: {},
    userTolerance: 50,
    userCertainty: 50,
    userLabels: [],
  });
});

test("the reducer does not mutate the state or draft it is given", () => {
  const before = begin();
  const draftBefore = JSON.stringify(before.draft);
  const stateBefore = JSON.stringify(before);
  quizReducer(before, { type: "toggleAnswer", answerId: "a1" });
  quizReducer(before, { type: "silenceClick", silenceType: "hostile" });
  quizReducer(before, { type: "next" });
  assert.equal(JSON.stringify(before), stateBefore);
  assert.equal(JSON.stringify(before.draft), draftBefore);
  assert.equal(before.questions.length, 2);
  assert.equal(q3.id, "q3");
});
