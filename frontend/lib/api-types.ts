export interface Label {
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
  answerId: string;
  answerIds?: string[];
  certainty: number;
  tolerance: number;
  isSilence: boolean;
  silenceType?: "apathetic" | "hostile";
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
export interface CoordinateBounds {
  min: number;
  max: number;
  avg?: number;
}
export interface FamilyMatch {
  family: string;
  matchPercentage: number;
  description?: string;
  founded?: string;
  origin?: string;
  members?: string | number;
  coordinates?: Record<string, CoordinateBounds>;
  topDenomination?: {
    name: string;
    matchPercentage: number;
  };
  allDenominations?: DenominationMatch[];
}
export type RankedFamily = FamilyMatch;
export interface PublicFamily {
  family: string;
  count: number;
  active_count: number;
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
export interface FamilyMetaRow {
  family_name: string;
  century?: string | null;
  region_origin?: string | null;
  approx_members?: string | null;
  description?: string | null;
  [column: string]: unknown;
}
