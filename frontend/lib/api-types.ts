/**
 * Wire types shared by the API layer and the screens that consume it.
 *
 * These used to live in the quiz feature (`app/[locale]/christian-denominations`)
 * while `lib/api.ts` imported them -- backwards: the shared layer depended on
 * one feature. They live here now and the feature re-exports them, so existing
 * imports keep working.
 */

export interface Label {
  /** Usually a string; the API sometimes sends the whole label object. */
  label: string | { label?: string };
  category: string;
  certainty: number;
  tolerance: number;
  questionId: string;
  desc?: string;
}

export interface Answer {
  id: string;
  text: string;
  desc: string;
}

export interface Question {
  id: string;
  category: string;
  question: string;
  answers: Answer[];
}

export interface UserResponse {
  questionId: string;
  /** Primary (first) selection; "skipped" when the question was left blank. */
  answerId: string;
  /** Every option affirmed on this question, in click order. */
  answerIds?: string[];
  certainty: number;
  tolerance: number;
  isSilence: boolean;
  /**
   * Internal wire value. `apathetic` covers "None of the above" and the
   * neutral "This question doesn't apply to me" fallback; `hostile` is the red
   * "I reject the question" fallback and scores differently.
   */
  silenceType?: "apathetic" | "hostile";
  /**
   * UI provenance only, never read by the scoring engine. "None of the above"
   * and either fallback card resolve to the same calculation, but they are
   * three different answers on screen, so the quiz has to remember which
   * control the reader actually used to light the right row on restore.
   * Legacy saved responses omit it; they are treated as "rail".
   */
  silenceSource?: "answer-none" | "rail";
}

export interface DenominationMatch {
  id: string;
  name: string;
  family: string;
  matchPercentage: number;
  description?: string;
  foundedyear?: string;
  regionorigin?: string;
  dimCoords?: Record<string, number>;
  isActive?: boolean;
  estMembers?: number | null;
}

/** A family's precomputed quick-mode axis span, as returned by the calculate API. */
export interface CoordinateBounds {
  min: number;
  max: number;
  avg?: number;
}

export interface FamilyMatch {
  family: string;
  matchPercentage: number;
  description?: string;
  /** Metadata the calculate API sends alongside the match (read by the results cards). */
  founded?: string;
  origin?: string;
  /**
   * The worker sends the family metadata value untouched: a number for most
   * families in the precomputed profiles, `""` when it is unknown. The results
   * cards format it to text at the point of display.
   */
  members?: string | number;
  /** Quick-mode axis bounds per raw axis name (read by the compass chart). */
  coordinates?: Record<string, CoordinateBounds>;
  topDenomination?: {
    name: string;
    matchPercentage: number;
  };
  allDenominations?: DenominationMatch[];
}

/**
 * The family match shape the calculate endpoint actually returns. It is the
 * base family match; the metadata and coordinate bounds it carries are part
 * of {@link FamilyMatch} now so the shared guard can check them.
 */
export type RankedFamily = FamilyMatch;

/** One family row of the anonymous `/api/denominations/families` payload. */
export interface PublicFamily {
  family: string;
  count: number;
  active_count: number;
  /** Approximate worldwide members, when the family table records a figure. */
  approx_members: number | null;
  description: string | null;
}

export interface CalculateResponse {
  status: string;
  dataVersion?: string;
  matches: DenominationMatch[];
  familyMatches?: FamilyMatch[];
  userDimCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  /**
   * The API sends one entry per affirmed option, so this is `Label[]`, not the
   * `string[]` the labels were once assumed to be.
   */
  userLabels: Label[];
  error?: string;
}

export type DevProfileResponse = Record<string, UserResponse | undefined> & {
  error?: string;
};

export interface DevProfileResponseData {
  profile?: DevProfileResponse;
  error?: string;
}

/** One row of the `/api/coordinates` payload (mode averages plus denomination metadata). */
export interface CoordinateRow {
  denomination_id: string;
  mode?: string;
  name?: string | null;
  family?: string | null;
  origin?: string | null;
  year?: string | number | null;
  region_origin?: string | null;
  founded_year?: string | number | null;
  description?: string | null;
  is_active?: number | boolean | null;
  est_members_global?: number | null;
  tolerance_score?: number | null;
  certainty_score?: number | null;
  [axis: string]: unknown;
}

/** One row of the `/api/families` payload. */
export interface FamilyMetaRow {
  family_name: string;
  century?: string | null;
  region_origin?: string | null;
  approx_members?: string | null;
  description?: string | null;
  [column: string]: unknown;
}

/** The shape of `/api/meta`. */
export interface MetaResponse {
  status: string;
  dataVersion: string;
  apiVersion: string;
}
