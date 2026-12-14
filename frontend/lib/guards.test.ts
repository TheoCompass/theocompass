import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isCalculateResponse,
  isCoordinateRow,
  isCoordinateRowList,
  isDevProfile,
  isFamilyMetaRow,
  isFamilyMetaRowList,
  isLabel,
  isPublicFamilyList,
  isQuestionList,
} from "./guards.ts";

const question = {
  id: "q1",
  category: "authority",
  question: "Where does authority lie?",
  answers: [{ id: "a1", text: "In Scripture", desc: "Sola scriptura" }],
};

const label = {
  label: "Sola scriptura",
  category: "authority",
  certainty: 3,
  tolerance: 2,
  questionId: "q1",
};

const match = { id: "d1", name: "Baptists", family: "Evangelical", matchPercentage: 87.5 };

function validCalculation() {
  return {
    status: "success",
    dataVersion: "v1",
    matches: [match],
    familyMatches: [{ family: "Evangelical", matchPercentage: 70 }],
    userDimCoords: { authority: 0.4 },
    userTolerance: 55,
    userCertainty: 44,
    userLabels: [label],
  };
}

test("a label accepts both wire shapes and rejects missing numeric fields", () => {
  assert.equal(isLabel(label), true);
  assert.equal(isLabel({ ...label, label: { label: "Sola scriptura" } }), true);
  assert.equal(isLabel({ ...label, label: {} }), true);
  assert.equal(isLabel({ ...label, certainty: "high" }), false);
  assert.equal(isLabel({ ...label, tolerance: Number.NaN }), false);
  assert.equal(isLabel({ ...label, questionId: 3 }), false);
  assert.equal(isLabel({ ...label, label: null }), false);
  assert.equal(isLabel({ ...label, desc: 42 }), false);
  assert.equal(isLabel(null), false);
});

test("a successful calculate payload is recognised field by field", () => {
  assert.equal(isCalculateResponse(validCalculation()), true);

  assert.equal(isCalculateResponse({ ...validCalculation(), status: "error" }), false);
  assert.equal(isCalculateResponse({ ...validCalculation(), matches: "nope" }), false);
  assert.equal(
    isCalculateResponse({ ...validCalculation(), matches: [{ id: "d1", name: "Baptists" }] }),
    false
  );
  assert.equal(
    isCalculateResponse({ ...validCalculation(), userDimCoords: { authority: "north" } }),
    false
  );
  assert.equal(isCalculateResponse({ ...validCalculation(), userTolerance: "wide" }), false);
  assert.equal(
    isCalculateResponse({ ...validCalculation(), familyMatches: [{ family: "Evangelical" }] }),
    false
  );
  assert.equal(isCalculateResponse({ ...validCalculation(), userLabels: [{ label: "broken" }] }), false);
  assert.equal(isCalculateResponse(null), false);
});

test("nested family match fields are checked before the results screen sees them", () => {
  const fullFamily = {
    family: "Evangelical",
    matchPercentage: 70,
    description: "A family.",
    founded: "18th century",
    origin: "North Atlantic",
    members: "100M",
    topDenomination: { ...match, description: "Baptists", dimCoords: { authority: 0.4 }, isActive: true, estMembers: 1000 },
    allDenominations: [match],
    coordinates: { authority: { min: 0, max: 100, avg: 50 } },
  };
  assert.equal(isCalculateResponse({ ...validCalculation(), familyMatches: [fullFamily] }), true);
  // Real /api/calculate payloads send numeric `members` for most families.
  assert.equal(isCalculateResponse({ ...validCalculation(), familyMatches: [{ ...fullFamily, members: 45000000 }] }), true);
  assert.equal(isCalculateResponse({ ...validCalculation(), familyMatches: [{ ...fullFamily, members: "" }] }), true);

  for (const broken of [
    { ...fullFamily, topDenomination: "Baptists" },
    { ...fullFamily, topDenomination: { name: "Baptists" } },
    { ...fullFamily, topDenomination: { ...match, matchPercentage: "high" } },
    { ...fullFamily, allDenominations: "bad" },
    { ...fullFamily, allDenominations: [{ id: "d1", name: "Baptists" }] },
    { ...fullFamily, allDenominations: [{ ...match, dimCoords: { authority: "north" } }] },
    { ...fullFamily, allDenominations: [{ ...match, isActive: "yes" }] },
    { ...fullFamily, coordinates: "bad" },
    { ...fullFamily, coordinates: { authority: { min: 0 } } },
    { ...fullFamily, coordinates: { authority: "bad" } },
    { ...fullFamily, founded: 1900 },
    { ...fullFamily, members: { count: 1 } },
    { ...fullFamily, members: Number.POSITIVE_INFINITY },
  ]) {
    assert.equal(
      isCalculateResponse({ ...validCalculation(), familyMatches: [broken] }),
      false,
      JSON.stringify(broken)
    );
  }
});

test("the public families list checks each row the home preview renders", () => {
  const family = { family: "Evangelical", count: 3, active_count: 2, approx_members: 1000, description: null };
  assert.equal(isPublicFamilyList([family]), true);
  assert.equal(isPublicFamilyList([]), true);
  assert.equal(isPublicFamilyList([{ ...family, approx_members: null, description: "notes" }]), true);

  assert.equal(isPublicFamilyList({}), false);
  assert.equal(isPublicFamilyList([{ ...family, family: 1 }]), false);
  assert.equal(isPublicFamilyList([{ ...family, count: "3" }]), false);
  assert.equal(isPublicFamilyList([{ ...family, approx_members: "many" }]), false);
  assert.equal(isPublicFamilyList([{ ...family, description: 5 }]), false);
  assert.equal(isPublicFamilyList([family, null]), false);
});

test("a question list requires every entry to be a complete question", () => {
  assert.equal(isQuestionList([question]), true);
  assert.equal(isQuestionList([]), true);
  assert.equal(isQuestionList({}), false);
  assert.equal(isQuestionList([{ ...question, answers: [{ id: "a1" }] }]), false);
  assert.equal(isQuestionList([question, null]), false);
});

test("a coordinate row needs an id and only well-typed optional fields", () => {
  assert.equal(isCoordinateRow({ denomination_id: "d1" }), true);
  assert.equal(
    isCoordinateRow({
      denomination_id: "d1",
      mode: "quick",
      name: null,
      family: "Evangelical",
      origin: "Europe",
      founded_year: 1609,
      is_active: 1,
      tolerance_score: 50,
      certainty_score: 44,
      theol_cons_lib_avg: 62,
    }),
    true
  );
  assert.equal(isCoordinateRowList([{ denomination_id: "d1" }, { denomination_id: "d2", mode: "quick" }]), true);

  assert.equal(isCoordinateRow({}), false);
  assert.equal(isCoordinateRow({ denomination_id: "" }), false);
  assert.equal(isCoordinateRow({ denomination_id: "d1", mode: 2 }), false);
  assert.equal(isCoordinateRow({ denomination_id: "d1", name: 7 }), false);
  assert.equal(isCoordinateRow({ denomination_id: "d1", is_active: "yes" }), false);
  assert.equal(isCoordinateRow({ denomination_id: "d1", tolerance_score: "high" }), false);
  assert.equal(isCoordinateRowList([{ denomination_id: "d1" }, {}]), false);
});

test("a family metadata row needs a name and optional text fields", () => {
  assert.equal(isFamilyMetaRow({ family_name: "Evangelical" }), true);
  assert.equal(
    isFamilyMetaRow({
      family_name: "Evangelical",
      century: "18th Century",
      region_origin: "North Atlantic",
      approx_members: "N/A (Historic)",
      description: "A family.",
    }),
    true
  );
  assert.equal(isFamilyMetaRowList([{ family_name: "Evangelical" }]), true);

  assert.equal(isFamilyMetaRow({}), false);
  assert.equal(isFamilyMetaRow({ family_name: 1 }), false);
  assert.equal(isFamilyMetaRow({ family_name: "Evangelical", approx_members: 100 }), false);
  assert.equal(isFamilyMetaRowList([{ family_name: "Evangelical" }, "nope"]), false);
});

test("the dev profile is a map of question ids to responses, plus an optional error", () => {
  const response = {
    questionId: "q1",
    answerId: "a1",
    certainty: 3,
    tolerance: 2,
    isSilence: false,
  };
  assert.equal(isDevProfile({ q1: response }), true);
  assert.equal(isDevProfile({ q1: response, q2: undefined }), true);
  assert.equal(isDevProfile({ error: "No data found for ID: d1" }), true);

  assert.equal(isDevProfile({ q1: { questionId: "q1" } }), false);
  assert.equal(isDevProfile({ q1: response, error: 500 }), false);
  assert.equal(isDevProfile([]), false);
});
