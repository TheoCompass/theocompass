import type { Env } from "./api-types";
import { handleCalculate } from "./calculate";
import { getDataVersion } from "./data-version";
import { d1QuotaResponse, d1QuotaScope } from "./d1-errors";
import { handleGetFeedback, handlePatchFeedback, handlePostFeedback } from "./feedback";
import { handleGetFoundingMembers, handlePostFoundingMember } from "./founding-members";
import { handleMailRoutes, handleUnsubscribe } from "./founding-members-mail";
import { jsonError, methodNotAllowed } from "./http";
import { handleGetIssueReports, handlePatchIssueReport, handlePostIssueReport } from "./issue-reports";
import {
  handleGetPublicDenomination,
  handleListPublicDenominations,
  handleListPublicFamilies,
} from "./public-denominations";
import { handleGetStats, handlePostQuizEvent } from "./quiz-stats";
import {
  handleGetRoadmap,
  handlePatchRoadmapTask,
  handleUnlockRoadmap,
  isDevToolsRequest,
} from "./roadmap";
interface QuestionCatalogueRow {
  question_id: string;
  category_code: string | null;
  full_text: string | null;
  answer_record_id: string | number | null;
  answer_text: string | null;
  answer_description: string | null;
}
interface QuestionCatalogueEntry {
  id: string;
  category: string | null;
  question: string | null;
  answers: Array<{ id: string; text: string | null; desc: string; isSilence: false }>;
}
interface DevProfileRow {
  questionId: string;
  answerId: string | null;
  certainty: string | null;
  tolerance: string | null;
}
interface DevProfileAnswer {
  questionId: string;
  answerId: string;
  certainty: number;
  tolerance: number;
  isSilence: false;
}
const parseCert = (c: unknown): number => {
  const s = String(c).toLowerCase();
  if (s.includes("certain")) return 3;
  if (s.includes("pretty")) return 2;
  if (s.includes("leaning")) return 1;
  return 0;
};
const parseTol = (t: unknown): number => {
  const s = String(t).toLowerCase();
  if (s.includes("accept")) return 4;
  if (s.includes("charitable")) return 3;
  if (s.includes("discern")) return 2;
  if (s.includes("opposed")) return 1;
  return 0;
};
async function handleGetDevProfile(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
  url: URL,
): Promise<Response> {
  if (!isDevToolsRequest(request, env)) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: corsHeaders,
    });
  }
  const denomId = url.searchParams.get("id");
  if (!denomId) {
    return new Response(JSON.stringify({ error: "Missing id parameter" }), {
      status: 400,
      headers: corsHeaders,
    });
  }
  try {
    const stmt = env.DB.prepare(`
      SELECT 
          dso.question_id as questionId,
          ao.id as answerId,
          da.certainty, 
          da.tolerance
      FROM denomination_selected_options dso
      LEFT JOIN denomination_answers da 
          ON dso.denomination_id = da.denomination_id AND dso.question_id = da.question_id
      LEFT JOIN answer_options ao 
          ON dso.question_id = ao.question_id AND dso.answer_text = ao.answer_text
      WHERE dso.denomination_id = ?
    `);
    const res = await stmt.bind(denomId).all<DevProfileRow>();
    if (!res.results || res.results.length === 0) {
      return new Response(JSON.stringify({ error: `No data found for ID: ${denomId}` }), {
        status: 404,
        headers: corsHeaders,
      });
    }
    const profile: Record<string, DevProfileAnswer> = {};
    res.results.forEach((row) => {
      if (!profile[row.questionId] && row.answerId) {
        profile[row.questionId] = {
          questionId: row.questionId,
          answerId: row.answerId,
          certainty: parseCert(row.certainty),
          tolerance: parseTol(row.tolerance),
          isSilence: false,
        };
      }
    });
    return new Response(JSON.stringify(profile), { status: 200, headers: corsHeaders });
  } catch (e: unknown) {
    const details = (e as { message?: string }).message;
    const quota = d1QuotaScope(e);
    if (quota) return d1QuotaResponse(quota, corsHeaders);
    console.error("DEV API SQL Error:", details);
    return new Response(JSON.stringify({ error: details }), {
      status: 500,
      headers: corsHeaders,
    });
  }
}
export async function handlePublicRoutes(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  const mailResponse = await handleMailRoutes(request, env, corsHeaders, url);
  if (mailResponse) return mailResponse;
  if (url.pathname === "/unsubscribe") {
    return await handleUnsubscribe(request, env, url);
  }
  if (url.pathname === "/api/coordinates") {
    const mode = url.searchParams.get("mode") || "quick";
    const { results } = await env.DB.prepare(`
      SELECT 
        c.denomination_id,
        c.mode,
        c.family,
        c.tolerance_score,
        c.certainty_score,
        c.theol_cons_lib_avg,
        c.social_cons_lib_avg,
        c.counter_pro_modern_avg,
        c.super_nat_avg,
        c.cult_sep_eng_avg,
        c.cleric_egal_avg,
        c.div_hum_agency_avg,
        c.commun_indiv_avg,
        c.liturg_spont_avg,
        c.sacram_funct_avg,
        c.literal_crit_avg,
        c.intellect_exper_avg,
        d.name, 
        d.family,
        d.region_origin as origin, 
        d.founded_year as year, 
        d.description,
        d.is_active,
        d.est_members_global
      FROM denomination_compass_coordinates c
      LEFT JOIN denominations d ON c.denomination_id = d.id
      WHERE c.mode = ?
      ORDER BY c.denomination_id
    `)
      .bind(mode)
      .all();
    return new Response(JSON.stringify(results), { headers: corsHeaders });
  }
  if (url.pathname === "/api/questions") {
    try {
      const mode = url.searchParams.get("mode") || "quick";
      let filterClause = "";
      let orderClause = "";
      if (mode === "quick") {
        filterClause = "WHERE q.include_quick = 1";
        orderClause = "ORDER BY q.display_order_quick ASC";
      } else if (mode === "standard") {
        filterClause = "WHERE q.include_standard = 1";
        orderClause = "ORDER BY q.display_order_standard ASC";
      } else if (mode === "deep") {
        filterClause = "WHERE q.include_deep = 1";
        orderClause = "ORDER BY q.display_order_deep ASC";
      } else {
        return new Response(JSON.stringify({ error: "Invalid mode parameter." }), {
          status: 400,
          headers: corsHeaders,
        });
      }
      const stmt = env.DB.prepare(`
        SELECT 
          q.id as question_id, 
          q.category_code as category_code, 
          q.full_text as full_text,
          a.id as answer_record_id,
          a.answer_text as answer_text,
          a.description as answer_description
        FROM questions q
        LEFT JOIN answer_options a ON q.id = a.question_id
        ${filterClause}
        ${orderClause}
      `);
      const { results } = await stmt.all<QuestionCatalogueRow>();
      const questionsMap = new Map<string, QuestionCatalogueEntry>();
      results.forEach((row) => {
        if (!questionsMap.has(row.question_id)) {
          questionsMap.set(row.question_id, {
            id: row.question_id,
            category: row.category_code,
            question: row.full_text,
            answers: [],
          });
        }
        if (row.answer_record_id) {
          questionsMap.get(row.question_id)!.answers.push({
            id: row.answer_record_id.toString(),
            text: row.answer_text,
            desc: row.answer_description || "",
            isSilence: false,
          });
        }
      });
      const formattedQuestions = Array.from(questionsMap.values());
      return new Response(JSON.stringify(formattedQuestions), { headers: corsHeaders });
    } catch (dbError: unknown) {
      const quota = d1QuotaScope(dbError);
      if (quota) return d1QuotaResponse(quota, corsHeaders);
      const message = (dbError as { message?: string }).message;
      console.error("SQL ERROR IN /api/questions:", message);
      return new Response(JSON.stringify({ error: "SQL Error", details: message }), {
        status: 500,
        headers: corsHeaders,
      });
    }
  }
  if (url.pathname === "/api/dev/profile" && request.method === "GET") {
    return await handleGetDevProfile(request, env, corsHeaders, url);
  }
  if (url.pathname === "/api/families") {
    const { results } = await env.DB.prepare("SELECT * FROM denomination_families").all();
    return new Response(JSON.stringify(results), { headers: corsHeaders });
  }
  if (request.method === "POST" && url.pathname === "/api/calculate") {
    return await handleCalculate(request, env, corsHeaders);
  }
  if (request.method === "GET" && url.pathname === "/api/roadmap") {
    return await handleGetRoadmap(env, corsHeaders);
  }
  if (request.method === "POST" && url.pathname === "/api/roadmap/unlock") {
    return await handleUnlockRoadmap(request, env, corsHeaders);
  }
  if (request.method === "PATCH" && url.pathname.startsWith("/api/roadmap/tasks/")) {
    const taskId = decodeURIComponent(url.pathname.slice("/api/roadmap/tasks/".length));
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(taskId)) {
      return jsonError("Invalid task id.", 400, corsHeaders);
    }
    return await handlePatchRoadmapTask(request, env, corsHeaders, taskId);
  }
  if (request.method === "POST" && url.pathname === "/api/quiz/events") {
    return await handlePostQuizEvent(request, env, corsHeaders, await getDataVersion(env));
  }
  if (request.method === "GET" && url.pathname === "/api/stats") {
    return await handleGetStats(env, corsHeaders, await getDataVersion(env));
  }
  if (request.method === "POST" && url.pathname === "/api/issue-reports") {
    return await handlePostIssueReport(
      request,
      env,
      corsHeaders,
      ctx,
      await getDataVersion(env),
    );
  }
  if (request.method === "GET" && url.pathname === "/api/issue-reports") {
    return await handleGetIssueReports(request, env, corsHeaders);
  }
  if (request.method === "PATCH" && url.pathname.startsWith("/api/issue-reports/")) {
    const reportId = Number(url.pathname.slice("/api/issue-reports/".length));
    if (!Number.isInteger(reportId) || reportId < 1) {
      return jsonError("Invalid report id.", 400, corsHeaders);
    }
    return await handlePatchIssueReport(request, env, corsHeaders, reportId);
  }
  if (request.method === "POST" && url.pathname === "/api/feedback") {
    return await handlePostFeedback(request, env, corsHeaders, await getDataVersion(env));
  }
  if (request.method === "GET" && url.pathname === "/api/feedback") {
    return await handleGetFeedback(request, env, corsHeaders);
  }
  if (request.method === "PATCH" && url.pathname.startsWith("/api/feedback/")) {
    const feedbackId = Number(url.pathname.slice("/api/feedback/".length));
    if (!Number.isInteger(feedbackId) || feedbackId < 1) {
      return jsonError("Invalid feedback id.", 400, corsHeaders);
    }
    return await handlePatchFeedback(request, env, corsHeaders, feedbackId);
  }
  if (request.method === "POST" && url.pathname === "/api/founding-members") {
    return await handlePostFoundingMember(request, env, corsHeaders);
  }
  if (request.method === "GET" && url.pathname === "/api/founding-members") {
    return await handleGetFoundingMembers(request, env, corsHeaders);
  }
  if (url.pathname === "/api/denominations/families") {
    if (request.method !== "GET") return methodNotAllowed(corsHeaders);
    return await handleListPublicFamilies(env, corsHeaders);
  }
  const publicDenominationItemMatch = /^\/api\/denominations\/([A-Za-z0-9_-]{1,64})$/.exec(
    url.pathname,
  );
  if (publicDenominationItemMatch) {
    if (request.method !== "GET") return methodNotAllowed(corsHeaders);
    return await handleGetPublicDenomination(env, corsHeaders, publicDenominationItemMatch[1]);
  }
  if (url.pathname === "/api/denominations") {
    if (request.method !== "GET") return methodNotAllowed(corsHeaders);
    return await handleListPublicDenominations(env, corsHeaders);
  }
  return null;
}
