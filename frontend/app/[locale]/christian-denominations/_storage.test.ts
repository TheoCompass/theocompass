import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSavedProgress,
  parseSavedResults,
  savedQuizState,
  readStored,
  removeStored,
  writeStored,
} from "./_storage.ts";

const question = {
  id: "q1",
  category: "authority",
  question: "Where does authority lie?",
  answers: [{ id: "a1", text: "In Scripture", desc: "Sola scriptura" }],
};

const answer = {
  questionId: "q1",
  answerId: "a1",
  answerIds: ["a1"],
  certainty: 80,
  tolerance: 60,
  isSilence: false,
};

function progress(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    questions: [question],
    userAnswers: { q1: answer },
    currentQuestionIndex: 0,
    selectedMode: "standard",
    ...overrides,
  });
}

test("a valid in-progress quiz round-trips", () => {
  const parsed = parseSavedProgress(progress());
  assert.ok(parsed);
  assert.equal(parsed.questions.length, 1);
  assert.equal(parsed.questions[0].id, "q1");
  assert.equal(parsed.questions[0].answers[0].text, "In Scripture");
  assert.equal(parsed.userAnswers.q1.answerId, "a1");
  assert.equal(parsed.userAnswers.q1.certainty, 80);
  assert.equal(parsed.selectedMode, "standard");
});

test("a silence answer with its optional fields is accepted", () => {
  const silent = {
    questionId: "q1",
    answerId: "silence_apathetic",
    answerIds: [],
    certainty: 50,
    tolerance: 50,
    isSilence: true,
    silenceType: "apathetic",
    silenceSource: "rail",
  };
  const parsed = parseSavedProgress(progress({ userAnswers: { q1: silent } }));
  assert.ok(parsed);
  assert.equal(parsed.userAnswers.q1.isSilence, true);
  assert.equal(parsed.userAnswers.q1.silenceType, "apathetic");
});

test("missing or corrupt storage yields no progress", () => {
  assert.equal(parseSavedProgress(null), null);
  assert.equal(parseSavedProgress(""), null);
  assert.equal(parseSavedProgress("{not json"), null);
  assert.equal(parseSavedProgress("null"), null);
  assert.equal(parseSavedProgress("[]"), null);
  assert.equal(parseSavedProgress(progress({ questions: [] })), null);
});

test("the old partial payload (answers without UserResponse shape) is rejected", () => {
  // This is what made the first render after restore call
  // restoreQuestionState(undefined-answer) and crash the controller.
  const partial = progress({ userAnswers: { q1: { selected: ["a1"] } } });
  assert.equal(parseSavedProgress(partial), null);
});

test("every restored answer must be complete, not just the first", () => {
  const partial = progress({
    userAnswers: { q1: answer, q1b: { ...answer, certainty: "high" } },
  });
  assert.equal(parseSavedProgress(partial), null);
});

test("malformed optional answer fields are rejected", () => {
  assert.equal(
    parseSavedProgress(progress({ userAnswers: { q1: { ...answer, answerIds: ["a1", 2] } } })),
    null
  );
  assert.equal(
    parseSavedProgress(
      progress({ userAnswers: { q1: { ...answer, silenceType: "anything" } } })
    ),
    null
  );
  assert.equal(
    parseSavedProgress(
      progress({ userAnswers: { q1: { ...answer, silenceSource: "somewhere" } } })
    ),
    null
  );
});

test("questions must carry the fields the renderer reads", () => {
  assert.equal(parseSavedProgress(progress({ questions: [{ ...question, id: 1 }] })), null);
  assert.equal(
    parseSavedProgress(progress({ questions: [{ ...question, answers: [{ id: "a1" }] }] })),
    null
  );
});

test("a non-finite or negative-safe index falls back to the first question", () => {
  assert.equal(parseSavedProgress(progress({ currentQuestionIndex: 4 }))?.currentQuestionIndex, 0);
  assert.equal(parseSavedProgress(progress({ currentQuestionIndex: -1 }))?.currentQuestionIndex, 0);
  assert.equal(parseSavedProgress(progress({ currentQuestionIndex: 0.5 }))?.currentQuestionIndex, 0);
  assert.equal(parseSavedProgress(progress({ currentQuestionIndex: "1" }))?.currentQuestionIndex, 0);
});

test("an unknown saved mode is ignored, not passed to the UI", () => {
  assert.equal(parseSavedProgress(progress({ selectedMode: "turbo" }))?.selectedMode, null);
  assert.equal(parseSavedProgress(progress({ selectedMode: null }))?.selectedMode, null);
});

const draft = {
  selectedAnswers: ["a1"],
  expandedInfo: null,
  isSilenceSelected: false,
  silenceType: null,
  silenceSource: null,
  multiSelectEnabled: false,
  certainty: 3,
  tolerance: 1,
};

test("a draft saved for the current question round-trips", () => {
  const parsed = parseSavedProgress(progress({ draft: { questionId: "q1", draft } }));
  assert.ok(parsed?.draft);
  assert.equal(parsed.draft.questionId, "q1");
  assert.deepEqual(parsed.draft.draft.selectedAnswers, ["a1"]);
  assert.equal(parsed.draft.draft.certainty, 3);
  assert.equal(parsed.draft.draft.tolerance, 1);
});

test("a payload written before drafts were saved still loads, without a draft", () => {
  const parsed = parseSavedProgress(progress());
  assert.ok(parsed);
  assert.equal(parsed.draft, null);
  assert.equal(parsed.userAnswers.q1.answerId, "a1");
});

test("a malformed draft is ignored without discarding the saved answers", () => {
  const badDrafts = [
    null,
    "draft",
    {},
    { questionId: 7, draft },
    { questionId: "q1", draft: { ...draft, selectedAnswers: ["a1", 7] } },
    { questionId: "q1", draft: { ...draft, expandedInfo: 1 } },
    { questionId: "q1", draft: { ...draft, isSilenceSelected: "no" } },
    { questionId: "q1", draft: { ...draft, silenceType: "whatever" } },
    { questionId: "q1", draft: { ...draft, silenceSource: "elsewhere" } },
    { questionId: "q1", draft: { ...draft, multiSelectEnabled: 1 } },
    { questionId: "q1", draft: { ...draft, certainty: "high" } },
    { questionId: "q1", draft: { ...draft, tolerance: null } },
  ];
  for (const bad of badDrafts) {
    const parsed = parseSavedProgress(progress({ draft: bad }));
    assert.ok(parsed, `progress should still load for draft ${JSON.stringify(bad)}`);
    assert.equal(parsed.draft, null);
    assert.equal(parsed.userAnswers.q1.answerId, "a1");
  }
});

test("a draft for another question, or naming answers that question lacks, is ignored", () => {
  assert.equal(
    parseSavedProgress(progress({ draft: { questionId: "q2", draft } }))?.draft,
    null
  );
  assert.equal(
    parseSavedProgress(progress({ draft: { questionId: "q1", draft: { ...draft, selectedAnswers: ["a9"] } } }))?.draft,
    null
  );
});

test("valid results round-trip with every field", () => {
  const raw = JSON.stringify({
    matches: [{ id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 }],
    familyMatches: [{ family: "Evangelical", matchPercentage: 70 }],
    userDimCoords: { authority: 0.4 },
    userTolerance: 55,
    userCertainty: 44,
    userLabels: [{ label: "Sola scriptura", category: "authority", certainty: 3, tolerance: 2, questionId: "q1" }],
    selectedMode: "quick",
    answeredCount: 12,
    userAnswers: {
      q1: { questionId: "q1", answerId: "a1", answerIds: ["a1"], certainty: 70, tolerance: 55, isSilence: false },
    },
  });
  const parsed = parseSavedResults(raw);
  assert.ok(parsed);
  assert.equal(parsed.matches[0].name, "Baptists");
  assert.equal(parsed.familyMatches[0].family, "Evangelical");
  assert.equal(parsed.userDimCoords.authority, 0.4);
  assert.equal(parsed.userTolerance, 55);
  assert.equal(parsed.userCertainty, 44);
  assert.equal(parsed.userLabels.length, 1);
  assert.equal(parsed.selectedMode, "quick");
  assert.equal(parsed.answeredCount, 12);
  assert.equal(parsed.userAnswers.q1.answerId, "a1");
});

test("malformed saved answers are dropped as a whole (older results have none)", () => {
  const match = { id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 };
  const valid = { questionId: "q1", answerId: "a1", certainty: 70, tolerance: 55, isSilence: false };
  const parsed = parseSavedResults(JSON.stringify({ matches: [match], userAnswers: { q1: valid } }));
  assert.ok(parsed);
  assert.equal(parsed.userAnswers.q1.answerId, "a1");

  const partial = parseSavedResults(
    JSON.stringify({ matches: [match], userAnswers: { q1: valid, q2: { questionId: "q2" } } }),
  );
  assert.ok(partial);
  assert.deepEqual(partial.userAnswers, {});

  const older = parseSavedResults(JSON.stringify({ matches: [match] }));
  assert.ok(older);
  assert.deepEqual(older.userAnswers, {});
});

test("results without usable matches are rejected (falls back to saved answers)", () => {
  assert.equal(parseSavedResults(null), null);
  assert.equal(parseSavedResults("not json"), null);
  assert.equal(parseSavedResults(JSON.stringify({ matches: [] })), null);
  assert.equal(parseSavedResults(JSON.stringify({ matches: "nope" })), null);
  assert.equal(
    parseSavedResults(JSON.stringify({ matches: [{ id: "d1", name: "X" }] })),
    null
  );
  assert.equal(
    parseSavedResults(
      JSON.stringify({ matches: [{ id: "d1", name: "X", family: "Y", matchPercentage: "80" }] })
    ),
    null
  );
});

test("malformed optional results fields get safe defaults", () => {
  const parsed = parseSavedResults(
    JSON.stringify({
      matches: [{ id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 }],
      familyMatches: [{ family: "Evangelical", matchPercentage: 70 }, { family: "broken" }],
      userDimCoords: { authority: "north" },
      userTolerance: "wide",
      userLabels: "none",
      selectedMode: "turbo",
      answeredCount: "many",
    })
  );
  assert.ok(parsed);
  assert.deepEqual(parsed.familyMatches, [{ family: "Evangelical", matchPercentage: 70 }]);
  assert.deepEqual(parsed.userDimCoords, {});
  assert.equal(parsed.userTolerance, 50);
  assert.equal(parsed.userCertainty, 50);
  assert.deepEqual(parsed.userLabels, []);
  assert.equal(parsed.selectedMode, null);
  assert.equal(parsed.answeredCount, 0);
});

test("malformed saved labels are dropped instead of cast into the renderer", () => {
  const parsed = parseSavedResults(
    JSON.stringify({
      matches: [{ id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 }],
      userLabels: [
        { label: "Sola scriptura", category: "authority", certainty: 3, tolerance: 2, questionId: "q1" },
        { label: "broken" },
        "not a label",
      ],
    })
  );
  assert.ok(parsed);
  assert.equal(parsed.userLabels.length, 1);
  assert.equal(parsed.userLabels[0].label, "Sola scriptura");
});

test("storage helpers are inert when there is no browser window", () => {
  assert.equal(readStored("theocompass_quiz_progress"), null);
  assert.equal(writeStored("theocompass_quiz_progress", "{}"), false);
  assert.doesNotThrow(() => removeStored("theocompass_quiz_progress"));
});

test("quiz entry state follows saved results, then saved progress, then fresh", () => {
  const results = JSON.stringify({
    matches: [{ id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 }],
  });
  assert.equal(savedQuizState(null, null), "not-started");
  assert.equal(savedQuizState(null, progress()), "in-progress");
  assert.equal(savedQuizState(results, progress()), "results");
  assert.equal(savedQuizState(results, null), "results");
  assert.equal(savedQuizState(JSON.stringify({ matches: [] }), progress()), "in-progress");
  assert.equal(savedQuizState("not json", progress()), "in-progress");
  assert.equal(savedQuizState("not json", "not json"), "not-started");
});
