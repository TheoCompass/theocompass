import type { UserResponse } from "./api-types";
import { loadProfiles, loadScoringData, baseWeight, certAmp, getPosture, postureFactor, TC_DIMS, tolAmp, type CalculatedRow, type ProfileFamily } from "./calculate-engine";
import { buildUserProfile, scoreDenominations, type DenominationMatch } from "./calculate-engine";
import { computeCertaintyAxis, computeToleranceAxis } from "./axis-scores";
import { resolveAnswerIds } from "./split-scores";
import { getDataVersion } from "./data-version";
import { d1QuotaResponse, d1QuotaScope } from "./d1-errors";
interface FamilyGroup {
  family: string;
  denominations: DenominationMatch[];
  totalScore: number;
  count: number;
}
interface CalculateEnv {
  DB: D1Database;
  THEOCOMPASS_CACHE: KVNamespace;
}
export async function handleCalculate(
  request: Request,
  env: CalculateEnv,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  try {
    const startTime = performance.now();
    const payload = await request.json<Record<string, UserResponse>>();
    const userAnswersArray = Object.values(payload);
    if (!userAnswersArray || userAnswersArray.length === 0) {
      return new Response(JSON.stringify({ error: "No answers provided" }), { status: 400, headers: corsHeaders });
    }
    const profiles = await loadProfiles(env);
    if (!profiles) {
      return new Response(
        JSON.stringify({ error: "Baseline data not found in KV. Run npm run kv:update-remote" }),
        { status: 500, headers: corsHeaders },
      );
    }
    const scoring = await loadScoringData(env);
    const totalD1RowsRead = scoring.rowsRead;
    const totalD1QueryTimeMs = scoring.queryTimeMs;
    const { answerScoring, hiddenDims, questionData } = scoring.data;
    const answerMap: Record<string, CalculatedRow> = {};
    answerScoring.forEach((score) => (answerMap[score.answerid as string] = score));
    const dimMap: Record<string, CalculatedRow> = {};
    hiddenDims.forEach((dim) => (dimMap[dim.questionid as string] = dim));
    const qMap: Record<string, CalculatedRow> = {};
    questionData.forEach((q) => (qMap[q.id as string] = q));
    const userProfile = buildUserProfile(userAnswersArray, qMap, dimMap, answerMap);
    const results = scoreDenominations(Object.values(profiles.denominations), userProfile);
    const familyProfiles = profiles.families;
    const familyMap = new Map<string, FamilyGroup>();
    results.forEach((denom) => {
      const familyName = denom.family;
      if (!familyName || familyName === "Unknown") return;
      let family = familyMap.get(familyName);
      if (!family) {
        family = { family: familyName, denominations: [], totalScore: 0, count: 0 };
        familyMap.set(familyName, family);
      }
      family.denominations.push(denom);
      family.totalScore += denom.matchPercentage;
      family.count += 1;
    });
    const familyMatches = Array.from(familyMap.values()).map((family) => {
      const avgMatch = family.totalScore / family.count;
      family.denominations.sort((a, b) => b.matchPercentage - a.matchPercentage);
      const fProfile: ProfileFamily = familyProfiles[family.family] || {};
      const fCoords = fProfile.coordinates?.quick || {};
      const fMeta = fProfile.metadata || {};
      return {
        family: family.family,
        matchPercentage: Number(avgMatch.toFixed(2)),
        topDenomination: family.denominations[0],
        allDenominations: family.denominations,
        coordinates: fCoords,
        description: fMeta.description || "No description available for this family.",
        founded: fMeta.founded || "",
        origin: fMeta.region || "",
        members: fMeta.members || "",
      };
    });
    familyMatches.sort((a, b) => b.matchPercentage - a.matchPercentage);
    const allMatches = results;
    const { userDimCoords, userTolerance, userCertainty, theologicalLabels } =
      await buildUserFingerprint(env, userAnswersArray, qMap, dimMap, answerMap);
    const endTime = performance.now();
    const computeTimeMs = (endTime - startTime).toFixed(2);
    console.log(
      `[Metrics] Math CPU Time: ${computeTimeMs}ms | D1 Rows Read: ${totalD1RowsRead} | D1 Query Time: ${totalD1QueryTimeMs}ms`,
    );
    const responseHeaders = {
      ...corsHeaders,
      "X-Compute-Time-ms": computeTimeMs.toString(),
      "X-D1-Rows-Read": totalD1RowsRead.toString(),
      "X-D1-Query-Time-ms": totalD1QueryTimeMs.toString(),
    };
    return new Response(
      JSON.stringify({
        status: "success",
        dataVersion: await getDataVersion(env),
        matches: allMatches,
        familyMatches: familyMatches,
        userDimCoords: userDimCoords,
        userTolerance: userTolerance,
        userCertainty: userCertainty,
        userLabels: theologicalLabels,
      }),
      { status: 200, headers: responseHeaders },
    );
  } catch (error: unknown) {
    const details = (error as { message?: string }).message;
    const quota = d1QuotaScope(error);
    if (quota) {
      console.error(`D1 FREE TIER ${quota.toUpperCase()} LIMIT REACHED (calculate):`, details);
      return d1QuotaResponse(quota, corsHeaders);
    }
    console.error("CALCULATION ERROR:", error);
    return new Response(
      JSON.stringify({ error: "Failed to process calculate request", details }),
      { status: 500, headers: corsHeaders },
    );
  }
}
export interface TheologicalLabel {
  label: string;
  desc: string;
  category: string;
  certainty: number;
  tolerance: number;
  questionId: string;
}
export interface UserFingerprint {
  userDimCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  theologicalLabels: TheologicalLabel[];
}
interface LabelRow {
  id: string;
  theological_label: string | null;
  description: string | null;
}
function dimensionCoordinates(
  userAnswers: readonly UserResponse[],
  qMap: Record<string, CalculatedRow>,
  dimMap: Record<string, CalculatedRow>,
  answerMap: Record<string, CalculatedRow>,
): Record<string, number> {
  const userDimCoords: Record<string, number> = {};
  TC_DIMS.forEach((dim) => {
    let dimWeightedSum = 0;
    let dimTotalWeight = 0;
    userAnswers.forEach((userAns) => {
      const qid = userAns.questionId;
      const qMeta = qMap[qid];
      const qDims = dimMap[qid];
      if (!qMeta || !qDims || !(Number(qDims[dim]) > 0)) return;
      const priority = Number(qMeta.priorityscore || qMeta.priority_score || 5);
      const bw = baseWeight(priority);
      const dimWLin = (Number(qDims[dim]) / 100) * bw;
      const uPosture = getPosture(userAns.isSilence, userAns.silenceType);
      if (uPosture !== "affirmed") return;
      const ids = resolveAnswerIds(userAns);
      let dimScoreSum = 0;
      let dimScoreCount = 0;
      for (const answerId of ids) {
        const ansData = answerMap[answerId];
        if (!ansData || isNaN(Number(ansData[dim]))) continue;
        dimScoreSum += Number(ansData[dim]);
        dimScoreCount += 1;
      }
      if (dimScoreCount === 0) return;
      const dimScore = dimScoreSum / dimScoreCount;
      const postureW =
        postureFactor(uPosture) * tolAmp(userAns.tolerance) * certAmp(userAns.certainty);
      const w = dimWLin * postureW;
      dimWeightedSum += dimScore * w;
      dimTotalWeight += w;
    });
    userDimCoords[dim] =
      dimTotalWeight > 0 ? Number((dimWeightedSum / dimTotalWeight).toFixed(1)) : 50;
  });
  return userDimCoords;
}
async function readLabels(
  env: { DB: D1Database },
  userAnswers: readonly UserResponse[],
  qMap: Record<string, CalculatedRow>,
): Promise<TheologicalLabel[]> {
  console.log("=== GENERATING USER LABELS ===");
  const theologicalLabels: TheologicalLabel[] = [];
  const affirmedAnswers = userAnswers.filter((ans) => !ans.isSilence);
  console.log("Affirmed answers count:", affirmedAnswers.length);
  const labelRequests = affirmedAnswers.flatMap((ans) =>
    resolveAnswerIds(ans)
      .filter((answerId) => answerId !== "")
      .map((answerId) => ({ answerId, ans })),
  );
  if (labelRequests.length === 0) {
    console.log("No affirmed answers - no labels generated");
    return theologicalLabels;
  }
  const userAnswerIds = labelRequests.map((req) => req.answerId);
  console.log("Fetching labels for first 3 answer IDs:", userAnswerIds.slice(0, 3));
  const labelRes = await env.DB.prepare(
    `SELECT id, theological_label, description 
    FROM answer_options 
    WHERE id IN (${userAnswerIds.map(() => "?").join(",")})`,
  )
    .bind(...userAnswerIds)
    .all<LabelRow>();
  console.log("Label query returned:", labelRes.results.length, "rows");
  const labelMap: Record<string, { label: string; desc: string }> = {};
  labelRes.results.forEach((row) => {
    const label = row.theological_label?.trim();
    if (label && label !== "N/A") {
      labelMap[row.id] = { label, desc: row.description || "" };
    }
  });
  labelRequests.forEach(({ answerId, ans }) => {
    const data = labelMap[answerId];
    if (data) {
      theologicalLabels.push({
        label: data.label,
        desc: data.desc,
        category: (qMap[ans.questionId]?.categorycode as string | undefined) || "GEN",
        certainty: Number(ans.certainty ?? 2),
        tolerance: Number(ans.tolerance ?? 2),
        questionId: ans.questionId,
      });
    }
  });
  console.log("Valid labels found:", Object.keys(labelMap).length);
  return theologicalLabels;
}
export async function buildUserFingerprint(
  env: { DB: D1Database },
  userAnswers: readonly UserResponse[],
  qMap: Record<string, CalculatedRow>,
  dimMap: Record<string, CalculatedRow>,
  answerMap: Record<string, CalculatedRow>,
): Promise<UserFingerprint> {
  const userDimCoords = dimensionCoordinates(userAnswers, qMap, dimMap, answerMap);
  console.log("--- STARTING TOLERANCE CALC ---");
  const tolAxis = computeToleranceAxis(
    userAnswers.map((userAns) => {
      const convinced = getPosture(userAns.isSilence, userAns.silenceType) === "affirmed";
      const cVal = Number(userAns.certainty ?? 2);
      const tVal = Number(userAns.tolerance ?? 2);
      if (convinced) {
        console.log(`QID: ${userAns.questionId} | C: ${cVal} | T: ${tVal}`);
      }
      return { certainty: cVal, tolerance: tVal, isSilence: !convinced };
    }),
  );
  const userTolerance = tolAxis.score;
  if (tolAxis.totalWeight > 0) {
    console.log(
      `FINAL TOLERANCE -> Sum: ${tolAxis.weightedSum.toFixed(2)} | Weight: ${tolAxis.totalWeight.toFixed(2)} | Score: ${userTolerance}`,
    );
  }
  const certAxis = computeCertaintyAxis(
    userAnswers.map((userAns) => ({
      certainty: Number(userAns.certainty ?? 2),
      tolerance: Number(userAns.tolerance ?? 2),
      isSilence: userAns.isSilence,
    })),
  );
  const userCertainty = certAxis.score;
  console.log(
    `FINAL CERTAINTY -> Sum: ${certAxis.weightedSum.toFixed(2)} | Weight: ${certAxis.totalWeight.toFixed(2)} | Samples: ${certAxis.count} | Score: ${userCertainty}`,
  );
  const theologicalLabels = await readLabels(env, userAnswers, qMap);
  return { userDimCoords, userTolerance, userCertainty, theologicalLabels };
}
