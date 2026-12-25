import { calibrateMatchPercentage } from "../../shared/rules/match-calibration.js";

export type CalculatedRow = Record<string, unknown>;
export interface ProfileDimension {
  values: (number | null | undefined)[];
}
export interface ProfileQuestionStats {
  answered?: boolean;
  C?: number;
  T?: number;
  posture?: string;
  splitCount?: number;
  dimensions?: Record<string, ProfileDimension>;
}
export interface ProfileDenominationMeta {
  id: string;
  name?: string;
  denominationname?: string;
  family?: string;
  description?: string;
  shortdescription?: string;
  founded?: string;
  foundedyear?: string;
  region?: string;
  regionorigin?: string;
}
export interface ProfileDenomination {
  denomination: ProfileDenominationMeta;
  perQuestion?: Record<string, ProfileQuestionStats>;
}
export interface ProfileFamily {
  metadata?: {
    description?: string;
    founded?: string;
    region?: string;
    members?: string | null;
  };
  coordinates?: { quick?: Record<string, unknown> };
}
export interface CachedProfiles {
  denominations: Record<string, ProfileDenomination>;
  families: Record<string, ProfileFamily>;
}
export interface ScoringData {
  answerScoring: CalculatedRow[];
  hiddenDims: CalculatedRow[];
  questionData: CalculatedRow[];
}
export interface CalculateDataEnv {
  DB: D1Database;
  THEOCOMPASS_CACHE: KVNamespace;
}
let cachedProfiles: CachedProfiles | null = null;
let cachedScoringData: ScoringData | null = null;
export async function loadProfiles(env: CalculateDataEnv): Promise<CachedProfiles | null> {
  if (cachedProfiles) {
    console.log("Warm start: Using in-memory denomination_profiles.");
    return cachedProfiles;
  }
  console.log("Cold start: Fetching denomination_profiles from KV...");
  const kvData = await env.THEOCOMPASS_CACHE.get<CachedProfiles>("denomination_profiles", "json");
  if (!kvData) return null;
  cachedProfiles = kvData;
  return cachedProfiles;
}
export async function loadScoringData(env: CalculateDataEnv): Promise<{
  data: ScoringData;
  rowsRead: number;
  queryTimeMs: number;
}> {
  if (cachedScoringData) return { data: cachedScoringData, rowsRead: 0, queryTimeMs: 0 };
  console.log("Cold start: Fetching scoring data from D1...");
  const dbStartTime = performance.now();
  const [scoringRes, dimensionsRes, questionsRes] = await env.DB.batch([
    env.DB.prepare(`
      SELECT s.*, a.answer_text as answertext, a.question_id as questionid 
      FROM answer_scoring s 
      LEFT JOIN answer_options a ON s.answer_id = a.id
    `),
    env.DB.prepare("SELECT * FROM hidden_dimensions"),
    env.DB.prepare("SELECT * FROM questions"),
  ]);
  const rowsRead =
    (scoringRes.meta?.rows_read || 0) +
    (dimensionsRes.meta?.rows_read || 0) +
    (questionsRes.meta?.rows_read || 0);
  const queryTimeMs = performance.now() - dbStartTime;
  const normalizeRow = (row: unknown): CalculatedRow => {
    const normalized: CalculatedRow = {};
    const source = row as Record<string, unknown>;
    for (const key in source) normalized[key.toLowerCase().replace(/_/g, "")] = source[key];
    return normalized;
  };
  cachedScoringData = {
    answerScoring: scoringRes.results.map(normalizeRow),
    hiddenDims: dimensionsRes.results.map(normalizeRow),
    questionData: questionsRes.results.map(normalizeRow),
  };
  return { data: cachedScoringData, rowsRead, queryTimeMs };
}
import { toleranceImportance } from "./axis-scores";
import type { UserResponse } from "./api-types";
import { applySplitDrag, NEUTRAL_AXIS_VALUE, schismFactor, scoredViewIds } from "./split-scores";
export const TC_DIMS = [
  "theolconslib",
  "socialconslib",
  "counterpromodern",
  "supernat",
  "cultsepeng",
  "clericegal",
  "divhumagency",
  "communindiv",
  "liturgspont",
  "sacramfunct",
  "literalcrit",
  "intellectexper",
] as const;
export type TcDimension = (typeof TC_DIMS)[number];
type Posture = "affirmed" | "apathetic" | "hostile";
export const DIM_TO_CACHE_KEY: Record<TcDimension, string> = {
  theolconslib: "Theol_Cons_Lib",
  socialconslib: "Social_Cons_Lib",
  counterpromodern: "Counter_Pro_Modern",
  supernat: "Super_Nat",
  cultsepeng: "Cult_Sep_Eng",
  clericegal: "Cleric_Egal",
  divhumagency: "Div_Hum_Agency",
  communindiv: "Commun_Indiv",
  liturgspont: "Liturg_Spont",
  sacramfunct: "Sacram_Funct",
  literalcrit: "Literal_Crit",
  intellectexper: "Intellect_Exper",
};
export function getPosture(isSilence: boolean, silenceType?: string): Posture {
  return isSilence ? (silenceType === "hostile" ? "hostile" : "apathetic") : "affirmed";
}
export function postureFactor(posture: string): number {
  return posture === "affirmed" ? 1.0 : posture === "hostile" ? 0.75 : 0.2;
}
export function certAmp(certainty: number): number {
  return 1 + certainty / 3;
}
export const tolAmp = toleranceImportance;
export function importanceSide(posture: string, certainty: number, tolerance: number): number {
  return postureFactor(posture) * tolAmp(tolerance) * certAmp(certainty);
}
export function baseWeight(priority: number): number {
  return Math.pow((priority || 5) / 10, 3);
}
export interface ProcessedDimension {
  dim: string;
  dimW: number;
  cacheDimKey: string;
  zA: number[];
}
export interface UserProfileEntry {
  bw: number;
  uPosture: Posture;
  uC: number;
  uT: number;
  uImp: number;
  processedDims: ProcessedDimension[];
  ids: string[];
}
export interface DenominationMatch {
  id: string;
  name: string;
  family: string;
  matchPercentage: number;
  description: string;
  foundedyear: string;
  regionorigin: string;
}
export function buildUserProfile(
  userAnswers: readonly UserResponse[],
  qMap: Record<string, CalculatedRow>,
  dimMap: Record<string, CalculatedRow>,
  answerMap: Record<string, CalculatedRow>,
): Map<string, UserProfileEntry> {
  const userProfile = new Map<string, UserProfileEntry>();
  userAnswers.forEach((userAns) => {
    const qid = userAns.questionId;
    const qMeta = qMap[qid];
    const qDims = dimMap[qid];
    if (!qMeta || !qDims) return;
    const priority = Number(qMeta.priorityscore || qMeta.priority_score || 5);
    const bw = baseWeight(priority);
    const uPosture = getPosture(userAns.isSilence, userAns.silenceType);
    let uC = userAns.certainty;
    let uT = userAns.tolerance;
    if (uPosture === "apathetic") {
      uC = 0;
      uT = 2;
    } else if (uPosture === "hostile") {
      uC = 3;
      uT = 1;
    }
    const uImp = importanceSide(uPosture, uC, uT);
    const relevantDims = TC_DIMS.filter((dim) => {
      const val = Number(qDims[dim]);
      return !isNaN(val) && val > 0;
    });
    if (relevantDims.length === 0) return;
    const viewIds = scoredViewIds(userAns);
    const processedDims = relevantDims.map((dim) => {
      const dimW = (Number(qDims[dim]) / 100) * bw;
      const zA = viewIds.map((answerId) => {
        const raw =
          answerMap[answerId] && answerMap[answerId][dim] != null
            ? Number(answerMap[answerId][dim])
            : NEUTRAL_AXIS_VALUE;
        return isNaN(raw) ? NEUTRAL_AXIS_VALUE : raw;
      });
      return { dim, dimW, cacheDimKey: DIM_TO_CACHE_KEY[dim], zA };
    });
    userProfile.set(qid, { bw, uPosture, uC, uT, uImp, processedDims, ids: viewIds });
  });
  return userProfile;
}
function scoreQuestion(
  uData: UserProfileEntry,
  dStats: ProfileQuestionStats,
): { score: number; effW: number } | null {
  const dAnswered = dStats.answered || false;
  const dPosture = dStats.posture || (dAnswered ? "affirmed" : "apathetic");
  const dC = dStats.C ?? 0;
  const dT = dStats.T ?? 2;
  const dImp = importanceSide(dPosture, dC, dT);
  const effW = uData.bw * ((uData.uImp + dImp) / 2);
  let silenceCase = 0;
  if (uData.uPosture !== "affirmed" && dPosture !== "affirmed") silenceCase = 3;
  else if (uData.uPosture !== "affirmed" || dPosture !== "affirmed") {
    const silentSide = uData.uPosture !== "affirmed" ? uData.uPosture : dPosture;
    silenceCase = silentSide === "hostile" ? 2 : 1;
  }
  const cAmp = 1 + (uData.uC + dC) / 6;
  const tAmp = 0.5 + (((4 - uData.uT) + (4 - dT)) * 2.5) / 8 + Math.abs(uData.uT - dT) / 8;
  const dPost = 5 * (Math.abs(uData.uC - dC) + Math.abs(uData.uT - dT));
  let silenceDim = 0;
  let rejectPenalty = 0;
  if (silenceCase === 1) silenceDim = 50;
  else if (silenceCase === 2) {
    silenceDim = 50;
    rejectPenalty = 10 * ((uData.uImp + dImp) / 2);
  }
  const splitCount = dAnswered ? dStats.splitCount || 1 : 1;
  const fB = schismFactor(dC, dT, splitCount);
  const selectionScores: number[] = [];
  for (let s = 0; s < uData.ids.length; s++) {
    const subScores: number[] = [];
    for (let i = 0; i < splitCount; i++) {
      let dimWeightedSum = 0;
      let dimTotalWeight = 0;
      for (const pd of uData.processedDims) {
        let zB: number | null | undefined = NEUTRAL_AXIS_VALUE;
        if (dAnswered && dStats.dimensions && dStats.dimensions[pd.cacheDimKey]) {
          zB = dStats.dimensions[pd.cacheDimKey].values[i];
        }
        const finalZB =
          isNaN(zB as number) || zB === null || zB === undefined ? NEUTRAL_AXIS_VALUE : zB;
        const dDim = silenceCase === 0 ? Math.abs(pd.zA[s] - finalZB) : silenceDim;
        const totalDist = dDim * cAmp * tAmp + dPost + rejectPenalty;
        const ceiling = Math.max(dDim * 6.0 + 35, 215);
        const sim = Math.max(0, Math.min(100, 100 * (1 - totalDist / ceiling)));
        dimWeightedSum += sim * pd.dimW;
        dimTotalWeight += pd.dimW;
      }
      if (dimTotalWeight > 0) subScores.push(dimWeightedSum / dimTotalWeight);
    }
    const perSelection = applySplitDrag(subScores, fB);
    if (perSelection) selectionScores.push(perSelection.score);
  }
  const fA = schismFactor(uData.uC, uData.uT, uData.ids.length);
  const combined = applySplitDrag(selectionScores, fA);
  return combined ? { score: combined.score, effW } : null;
}
export function scoreDenominations(
  activeDenominations: readonly ProfileDenomination[],
  userProfile: Map<string, UserProfileEntry>,
): DenominationMatch[] {
  const results = activeDenominations.map((denom) => {
    let weightedSum = 0;
    let totalWeight = 0;
    const denomId = denom.denomination.id;
    const denomStats = denom.perQuestion || {};
    for (const [qid, uData] of userProfile.entries()) {
      const outcome = scoreQuestion(uData, denomStats[qid] || {});
      if (outcome && Number.isFinite(outcome.effW)) {
        weightedSum += outcome.score * outcome.effW;
        totalWeight += outcome.effW;
      }
    }
    const meta = denom.denomination;
    return {
      id: denomId,
      name: meta.name || meta.denominationname || "Unknown Denomination",
      family: meta.family || "Unknown",
      matchPercentage:
        totalWeight > 0 && Number.isFinite(weightedSum) && Number.isFinite(totalWeight)
          ? Number(calibrateMatchPercentage(weightedSum / totalWeight).toFixed(2))
          : 0,
      description:
        meta.description || meta.shortdescription || "No description available for this tradition.",
      foundedyear: meta.founded || meta.foundedyear || "",
      regionorigin: meta.region || meta.regionorigin || "",
    };
  });
  return results.sort((a, b) => b.matchPercentage - a.matchPercentage);
}
