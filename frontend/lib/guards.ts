/**
 * Runtime shape checks for data that crosses an untrusted boundary.
 *
 * Two kinds live here:
 *
 *  - browser persistence (`localStorage`): a restored payload may come from an
 *    older build, a hand edit, or a partial write. These guards moved here from
 *    the quiz's `_storage.ts` so that module owns parsing, not shape trivia.
 *  - network responses in the quiz result path: `lib/api.ts` used to cast
 *    `/api/calculate`, `/api/questions`, `/api/coordinates` and
 *    `/api/families` straight into their TypeScript types. A cast checks
 *    nothing, so a wrong-shaped payload became a render-time crash. These
 *    guards are the check `request<T>` deliberately does not do.
 *
 * Guards are strict about the fields the UI dereferences and tolerant about
 * optional ones. They are not generated validators and not a substitute for
 * the server validating input.
 */

import type {
  Answer,
  CalculateResponse,
  CoordinateBounds,
  CoordinateRow,
  DenominationMatch,
  DevProfileResponse,
  FamilyMatch,
  FamilyMetaRow,
  Label,
  PublicFamily,
  Question,
  UserResponse,
} from "./api-types";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isNumberRecord(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every(isFiniteNumber);
}

export function isAnswer(value: unknown): value is Answer {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.text === "string" &&
    typeof value.desc === "string"
  );
}

export function isQuestion(value: unknown): value is Question {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.category === "string" &&
    typeof value.question === "string" &&
    Array.isArray(value.answers) &&
    value.answers.every(isAnswer)
  );
}

export function isQuestionList(value: unknown): value is Question[] {
  return Array.isArray(value) && value.every(isQuestion);
}

export function isUserResponse(value: unknown): value is UserResponse {
  if (!isRecord(value)) return false;
  if (typeof value.questionId !== "string" || typeof value.answerId !== "string") return false;
  if (!isFiniteNumber(value.certainty) || !isFiniteNumber(value.tolerance)) return false;
  if (typeof value.isSilence !== "boolean") return false;
  if (
    value.answerIds !== undefined &&
    (!Array.isArray(value.answerIds) || !value.answerIds.every((id) => typeof id === "string"))
  ) {
    return false;
  }
  if (
    value.silenceType !== undefined &&
    value.silenceType !== "apathetic" &&
    value.silenceType !== "hostile"
  ) {
    return false;
  }
  if (
    value.silenceSource !== undefined &&
    value.silenceSource !== "answer-none" &&
    value.silenceSource !== "rail"
  ) {
    return false;
  }
  return true;
}

/** The `/api/dev/profile` payload: questionId -> response, plus an optional error. */
export function isDevProfile(value: unknown): value is DevProfileResponse {
  if (!isRecord(value)) return false;
  for (const [key, entry] of Object.entries(value)) {
    if (key === "error") {
      if (entry !== undefined && typeof entry !== "string") return false;
      continue;
    }
    if (entry !== undefined && !isUserResponse(entry)) return false;
  }
  return true;
}

export function isDenominationMatch(value: unknown): value is DenominationMatch {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || typeof value.name !== "string") return false;
  if (typeof value.family !== "string" || !isFiniteNumber(value.matchPercentage)) return false;
  for (const key of ["description", "foundedyear", "regionorigin"] as const) {
    const entry = value[key];
    if (entry !== undefined && typeof entry !== "string") return false;
  }
  if (value.dimCoords !== undefined && !isNumberRecord(value.dimCoords)) return false;
  if (value.isActive !== undefined && typeof value.isActive !== "boolean") return false;
  if (value.estMembers !== undefined && value.estMembers !== null && !isFiniteNumber(value.estMembers)) {
    return false;
  }
  return true;
}

function isCoordinateBounds(value: unknown): value is CoordinateBounds {
  return (
    isRecord(value) &&
    isFiniteNumber(value.min) &&
    isFiniteNumber(value.max) &&
    (value.avg === undefined || isFiniteNumber(value.avg))
  );
}

export function isFamilyMatch(value: unknown): value is FamilyMatch {
  if (!isRecord(value)) return false;
  if (typeof value.family !== "string" || !isFiniteNumber(value.matchPercentage)) return false;
  for (const key of ["description", "founded", "origin"] as const) {
    const entry = value[key];
    if (entry !== undefined && typeof entry !== "string") return false;
  }
  if (
    value.members !== undefined &&
    typeof value.members !== "string" &&
    !isFiniteNumber(value.members)
  ) {
    return false;
  }
  if (value.topDenomination !== undefined) {
    const top = value.topDenomination;
    if (!isRecord(top) || typeof top.name !== "string" || !isFiniteNumber(top.matchPercentage)) {
      return false;
    }
  }
  if (
    value.allDenominations !== undefined &&
    (!Array.isArray(value.allDenominations) || !value.allDenominations.every(isDenominationMatch))
  ) {
    return false;
  }
  if (value.coordinates !== undefined) {
    if (!isRecord(value.coordinates) || !Object.values(value.coordinates).every(isCoordinateBounds)) {
      return false;
    }
  }
  return true;
}

/** One row of the anonymous families list, as the home-page preview consumes it. */
export function isPublicFamily(value: unknown): value is PublicFamily {
  if (!isRecord(value)) return false;
  if (typeof value.family !== "string") return false;
  if (!isFiniteNumber(value.count) || !isFiniteNumber(value.active_count)) return false;
  if (value.approx_members !== null && !isFiniteNumber(value.approx_members)) return false;
  if (value.description !== null && typeof value.description !== "string") return false;
  return true;
}

export function isPublicFamilyList(value: unknown): value is PublicFamily[] {
  return Array.isArray(value) && value.every(isPublicFamily);
}

export function isLabel(value: unknown): value is Label {
  if (!isRecord(value)) return false;
  if (typeof value.category !== "string") return false;
  if (!isFiniteNumber(value.certainty) || !isFiniteNumber(value.tolerance)) return false;
  if (typeof value.questionId !== "string") return false;
  if (value.desc !== undefined && typeof value.desc !== "string") return false;

  const label = value.label;
  if (typeof label === "string") return true;
  if (!isRecord(label)) return false;
  return label.label === undefined || typeof label.label === "string";
}

/** A successful `/api/calculate` payload: the exact shape the results screen renders. */
export function isCalculateResponse(value: unknown): value is CalculateResponse {
  if (!isRecord(value)) return false;
  if (value.status !== "success") return false;
  if (!Array.isArray(value.matches) || !value.matches.every(isDenominationMatch)) return false;
  if (
    value.familyMatches !== undefined &&
    (!Array.isArray(value.familyMatches) || !value.familyMatches.every(isFamilyMatch))
  ) {
    return false;
  }
  if (!isNumberRecord(value.userDimCoords)) return false;
  if (!isFiniteNumber(value.userTolerance) || !isFiniteNumber(value.userCertainty)) return false;
  if (!Array.isArray(value.userLabels) || !value.userLabels.every(isLabel)) return false;
  if (value.dataVersion !== undefined && typeof value.dataVersion !== "string") return false;
  if (value.error !== undefined && typeof value.error !== "string") return false;
  return true;
}

/** One `/api/coordinates` row. Only the identity fields are required; the rest are checked when present. */
export function isCoordinateRow(value: unknown): value is CoordinateRow {
  if (!isRecord(value)) return false;
  if (typeof value.denomination_id !== "string" || value.denomination_id === "") return false;
  if (value.mode !== undefined && typeof value.mode !== "string") return false;
  const nullableStringFields = [
    "name",
    "family",
    "origin",
    "region_origin",
    "description",
  ] as const;
  for (const key of nullableStringFields) {
    if (value[key] !== undefined && value[key] !== null && typeof value[key] !== "string") return false;
  }
  for (const key of ["year", "founded_year"] as const) {
    const entry = value[key];
    if (
      entry !== undefined &&
      entry !== null &&
      typeof entry !== "string" &&
      !isFiniteNumber(entry)
    ) {
      return false;
    }
  }
  if (
    value.is_active !== undefined &&
    value.is_active !== null &&
    typeof value.is_active !== "boolean" &&
    typeof value.is_active !== "number"
  ) {
    return false;
  }
  for (const key of ["est_members_global", "tolerance_score", "certainty_score"] as const) {
    const entry = value[key];
    if (entry !== undefined && entry !== null && !isFiniteNumber(entry)) return false;
  }
  return true;
}

export function isCoordinateRowList(value: unknown): value is CoordinateRow[] {
  return Array.isArray(value) && value.every(isCoordinateRow);
}

/** One `/api/families` row. */
export function isFamilyMetaRow(value: unknown): value is FamilyMetaRow {
  if (!isRecord(value)) return false;
  if (typeof value.family_name !== "string") return false;
  for (const key of ["century", "region_origin", "approx_members", "description"] as const) {
    const entry = value[key];
    if (entry !== undefined && entry !== null && typeof entry !== "string") return false;
  }
  return true;
}

export function isFamilyMetaRowList(value: unknown): value is FamilyMetaRow[] {
  return Array.isArray(value) && value.every(isFamilyMetaRow);
}
