// Add KV to your Env interface
import { computeCertaintyAxis, computeToleranceAxis, toleranceImportance } from "./axis-scores";
import { adminGate, handleGetRoadmap, handlePatchRoadmapTask, handleUnlockRoadmap, isDevToolsRequest } from "./roadmap";
import {
  handleGetAdminDenomination,
  handleGetAdminDenominations,
  handleImportDenomination,
  handleSaveAdminDenomination,
} from "./admin-denominations";
import {
  handleCreateAdminQuestion,
  handleGetAdminQuestion,
  handleGetAdminQuestions,
  handleImportQuestion,
  handleSaveAdminQuestion,
  handleSaveHiddenDimensions,
  handleSaveOptionScoring,
  handleSaveQuestionMatrix,
} from "./admin-questions";
import {
  handleBulkCreateSourceRefs,
  handleCreateSourceRef,
  handleDeleteSourceRef,
  handleListSourceRefs,
  handleUpdateSourceRef,
} from "./admin-source-refs";
import {
  handleGetDenominationMatrix,
  handleSaveDenominationMatrix,
} from "./admin-denomination-matrix";
import {
  handleGetPublicDenomination,
  handleListPublicDenominations,
  handleListPublicFamilies,
} from "./public-denominations";
import { handleGetStats, handlePostQuizEvent } from "./quiz-stats";
import {
  handleGetIssueReports,
  handlePatchIssueReport,
  handlePostIssueReport,
  type FlagMailer,
} from "./issue-reports";
import { handleGetFeedback, handlePatchFeedback, handlePostFeedback } from "./feedback";
import { handleGetFoundingMembers, handlePostFoundingMember } from "./founding-members";
import {
  resolveAnswerIds,
  scoredViewIds,
  schismFactor,
  applySplitDrag,
  NEUTRAL_AXIS_VALUE,
} from "./split-scores";
import { d1QuotaResponse, d1QuotaScope } from "./d1-errors";

export interface Env {
  DB: D1Database;
  THEOCOMPASS_CACHE: KVNamespace; // <-- ADD THIS
  /**
   * Moderator code for roadmap status edits. Set it in production with
   * `wrangler secret put ADMIN_CODE`; when unset the worker falls back to "mod"
   * so a fresh clone can edit locally. It only guards the roadmap, never
   * anything sensitive.
   */
  ADMIN_CODE?: string;
  /**
   * Access code for the quiz's developer shortcuts (`GET /api/dev/profile`).
   * Set it with `wrangler secret put DEV_TOOLS_CODE`; when it is unset only
   * localhost requests are answered. Deployed requests carry it in the
   * `X-Dev-Tools-Code` header, typed into the quiz's developer dialog.
   */
  DEV_TOOLS_CODE?: string;
  /**
   * Optional `send_email` binding for in-quiz issue reports (see
   * `wrangler.jsonc`). When it is absent -- locally, in tests, or before Email
   * Routing is set up -- reports are still stored; only the notification is
   * skipped.
   */
  FLAG_EMAIL?: FlagMailer;
  /** Envelope sender for those notifications; defaults to flags@theocompass.com. */
  FLAG_EMAIL_FROM?: string;
  /** Recipient; defaults to theocompass.project@gmail.com. */
  FLAG_EMAIL_TO?: string;
  /**
   * Fallback notification channel (Discord or ntfy webhook) for an account whose
   * domain has no Email Routing. Set with `wrangler secret put FLAG_WEBHOOK_URL`.
   */
  FLAG_WEBHOOK_URL?: string;
}

export interface UserResponse {
  questionId: string;
  /**
   * Primary (first) selection, kept required so saved quizzes written before
   * multi-select -- and any older client -- still restore. Silence sends
   * "skipped".
   */
  answerId: string;
  /**
   * Phase 0.1: every option the user affirms on this question, in click order.
   * When absent the engine falls back to `[answerId]`, which is also what keeps
   * a single choice bit-identical to the pre-multi-select scoring.
   */
  answerIds?: string[];
  certainty: number;
  tolerance: number;
  isSilence: boolean;
  silenceType?: "apathetic" | "hostile";
}

// <-- ADD THIS GLOBAL CACHE VARIABLE
let cachedProfiles: any = null;
let cachedScoringData: any = null; // We can cache the scoring/dimensions too!
let cachedDataVersion: string | null = null;

// 0.6: dataset version stamp, read once from app_meta and cached per isolate.
async function getDataVersion(env: Env): Promise<string> {
  if (cachedDataVersion) return cachedDataVersion;
  try {
    const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = 'dataset_version'").first();
    cachedDataVersion = row && (row as any).value ? String((row as any).value) : "unknown";
  } catch {
    cachedDataVersion = "unknown";
  }
  return cachedDataVersion!;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Set up CORS headers so your Next.js frontend can fetch this data
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Admin-Code, X-Dev-Tools-Code, X-Compute-Time-ms, X-D1-Rows-Read, X-D1-Query-Time-ms",
      // Retry-After is not a CORS-safelisted response header, so the free-tier
      // quota 503 (see src/d1-errors.ts) has to name it here to be readable.
      "Access-Control-Expose-Headers": "X-Compute-Time-ms, X-D1-Rows-Read, X-D1-Query-Time-ms, Retry-After",
      "Content-Type": "application/json",
    };


    // Handle CORS preflight requests
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      // -----------------------------------------------------------------
      // ENDPOINT 1: Scattermap Coordinates
      // -----------------------------------------------------------------
      if (url.pathname === "/api/coordinates") {
        const mode = url.searchParams.get('mode') || 'quick';
        // JOIN the coordinates with the master denominations table to get names and metadata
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
        `).bind(mode).all();
        
        return new Response(JSON.stringify(results), { headers: corsHeaders });
      }


      // -----------------------------------------------------------------
      // ENDPOINT 2: Question Catalogue
      // -----------------------------------------------------------------
      if (url.pathname === "/api/questions") {
        try {
          // 1. Get the mode parameter from the URL (default to quick)
          const mode = url.searchParams.get('mode') || 'quick';

          // 2. Build dynamic SQL based on mode
          let filterClause = "";
          let orderClause = "";

          if (mode === 'quick') {
            filterClause = "WHERE q.include_quick = 1";
            orderClause = "ORDER BY q.display_order_quick ASC";
          } else if (mode === 'standard') {
            filterClause = "WHERE q.include_standard = 1";
            orderClause = "ORDER BY q.display_order_standard ASC";
          } else if (mode === 'deep') {
            filterClause = "WHERE q.include_deep = 1";
            orderClause = "ORDER BY q.display_order_deep ASC";
          } else {
            return new Response(JSON.stringify({ error: "Invalid mode parameter." }), { status: 400, headers: corsHeaders });
          }

          // 3. Execute the JOIN query with the dynamic clauses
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

          const { results } = await stmt.all();

          // 4. Map the flat SQL results into nested JSON
          const questionsMap = new Map();

          // Because we order by display_order in SQL, the first time we see a question_id, 
          // it is in the correct sequence. A Map preserves insertion order in JavaScript!
          results.forEach((row: any) => {
            if (!questionsMap.has(row.question_id)) {
              questionsMap.set(row.question_id, {
                id: row.question_id,           
                category: row.category_code,   
                question: row.full_text,       
                answers: []
              });
            }

            if (row.answer_record_id) {
              questionsMap.get(row.question_id).answers.push({
                id: row.answer_record_id.toString(),
                text: row.answer_text,
                desc: row.answer_description || "",
                isSilence: false
              });
            }
          });

          const formattedQuestions = Array.from(questionsMap.values());
          return new Response(JSON.stringify(formattedQuestions), { headers: corsHeaders });
          
        } catch (dbError: any) {
          // This endpoint catches its own errors, so the quota check cannot wait
          // for the handler at the bottom of `fetch`: without it a depleted free
          // tier would look like broken SQL and the quiz would tell the reader
          // to check their own setup.
          const quota = d1QuotaScope(dbError);
          if (quota) return d1QuotaResponse(quota, corsHeaders);

          console.error("SQL ERROR IN /api/questions:", dbError.message);
          return new Response(JSON.stringify({ error: "SQL Error", details: dbError.message }), { 
            status: 500, 
            headers: corsHeaders 
          });
        }
      }

      // -----------------------------------------------------------------
      // ENDPOINT 3: Pairwise Alignment Matrix
      // Replaces: pairwise_alignment.json
      // -----------------------------------------------------------------
      if (url.pathname === "/api/alignment") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM pairwise_alignments"
        ).all();
        
        return new Response(JSON.stringify(results), { headers: corsHeaders });
      }

      // -----------------------------------------------------------------
      // ENDPOINT 4: Get Scoring Math (GET)
      // For frontend client-side calculation (Option B)
      // -----------------------------------------------------------------
      if (url.pathname === "/api/scoring" && request.method === "GET") {
        const dimensions = await env.DB.prepare("SELECT * FROM hidden_dimensions").all();
        const answers = await env.DB.prepare("SELECT * FROM answer_scoring").all();
        
        return new Response(JSON.stringify({
          hidden_dimensions: dimensions.results,
          answer_scoring: answers.results
        }), { headers: corsHeaders });
      }


    // -----------------------------------------------------------------
    // DEV ENDPOINT: Fetch a Denomination's Profile
    // -----------------------------------------------------------------
    if (url.pathname === '/api/dev/profile' && request.method === 'GET') {
      // Dev tool: localhost always answers, a deployment only when the caller
      // presents the DEV_TOOLS_CODE secret in X-Dev-Tools-Code. Without the
      // secret configured, every deployed request is refused.
      if (!isDevToolsRequest(request, env)) {
        return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: corsHeaders });
      }
      const denomId = url.searchParams.get('id');
      if (!denomId) return new Response(JSON.stringify({ error: "Missing id parameter" }), { status: 400, headers: corsHeaders });

      try {
        // Find all selected options for a specific denomination and get their AnswerIDs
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
        
        const res = await stmt.bind(denomId).all();
        
        if (!res.results || res.results.length === 0) {
           return new Response(JSON.stringify({ error: `No data found for ID: ${denomId}` }), { status: 404, headers: corsHeaders });
        }

        const parseCert = (c: any) => {
          const s = String(c).toLowerCase();
          if (s.includes('certain')) return 3;
          if (s.includes('pretty')) return 2;
          if (s.includes('leaning')) return 1;
          return 0;
        };
        
        const parseTol = (t: any) => {
          const s = String(t).toLowerCase();
          if (s.includes('accept')) return 4;
          if (s.includes('charitable')) return 3;
          if (s.includes('discern')) return 2;
          if (s.includes('opposed')) return 1;
          return 0;
        };

        const profile: Record<string, any> = {};
        
        res.results.forEach((row: any) => {
          // Deliberately one answer per question: this endpoint exists to prove
          // that a tradition's own profile scores 100 %, and a split tradition
          // replayed as several selections would be dragged on both sides of the
          // schism. Multi-select is exercised through the quiz itself.
          if (!profile[row.questionId] && row.answerId) {
            profile[row.questionId] = {
              questionId: row.questionId,
              answerId: row.answerId,
              certainty: parseCert(row.certainty),
              tolerance: parseTol(row.tolerance),
              isSilence: false
            };
          }
        });
        
        return new Response(JSON.stringify(profile), { status: 200, headers: corsHeaders });
      } catch (e: any) {
        const quota = d1QuotaScope(e);
        if (quota) return d1QuotaResponse(quota, corsHeaders);

        console.error("DEV API SQL Error:", e.message);
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
      }
    }




      // -----------------------------------------------------------------
      // ENDPOINT 5: Calculate Matches (POST)
      // The core engine for TheoCompass
      // -----------------------------------------------------------------
      // -----------------------------------------------------------------
      // ENDPOINT 6: Family Metadata (denomination_families)
      // Replaces: hardcoded FAMILY_METADATA in frontend/lib/taxonomy.ts
      // -----------------------------------------------------------------
      if (url.pathname === "/api/families") {
        const { results } = await env.DB.prepare("SELECT * FROM denomination_families").all();
        return new Response(JSON.stringify(results), { headers: corsHeaders });
      }

      // -----------------------------------------------------------------
      // ENDPOINT: Dataset meta (version stamp)
      // -----------------------------------------------------------------
      if (url.pathname === "/api/meta") {
        const dataVersion = await getDataVersion(env);
        return new Response(JSON.stringify({ status: "success", dataVersion, apiVersion: "2.0" }), { headers: corsHeaders });
      }

      if (request.method === "POST" && url.pathname === "/api/calculate") {
        return await handleCalculate(request, env, corsHeaders);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 7: Roadmap - content + moderator status edits
      // -----------------------------------------------------------------
      if (request.method === "GET" && url.pathname === "/api/roadmap") {
        return await handleGetRoadmap(env, corsHeaders);
      }

      // Validates the moderator code without writing anything, so the UI can
      // unlock before the first edit.
      if (request.method === "POST" && url.pathname === "/api/roadmap/unlock") {
        return await handleUnlockRoadmap(request, env, corsHeaders);
      }

      if (request.method === "PATCH" && url.pathname.startsWith("/api/roadmap/tasks/")) {
        const taskId = decodeURIComponent(url.pathname.slice("/api/roadmap/tasks/".length));
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(taskId)) {
          return new Response(JSON.stringify({ error: "Invalid task id." }), {
            status: 400,
            headers: corsHeaders,
          });
        }
        return await handlePatchRoadmapTask(request, env, corsHeaders, taskId);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 8: Quiz completion events + aggregate stats
      // -----------------------------------------------------------------
      if (request.method === "POST" && url.pathname === "/api/quiz/events") {
        return await handlePostQuizEvent(request, env, corsHeaders, await getDataVersion(env));
      }

      if (request.method === "GET" && url.pathname === "/api/stats") {
        return await handleGetStats(env, corsHeaders);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 9: In-quiz issue reports + triage queue
      // -----------------------------------------------------------------
      if (request.method === "POST" && url.pathname === "/api/issue-reports") {
        return await handlePostIssueReport(request, env, corsHeaders, ctx, await getDataVersion(env));
      }

      // The triage queue. Moderator code in the header, same as the roadmap
      // edits: these rows describe a question, never a person.
      if (request.method === "GET" && url.pathname === "/api/issue-reports") {
        return await handleGetIssueReports(request, env, corsHeaders);
      }

      if (request.method === "PATCH" && url.pathname.startsWith("/api/issue-reports/")) {
        const reportId = Number(url.pathname.slice("/api/issue-reports/".length));
        if (!Number.isInteger(reportId) || reportId < 1) {
          return new Response(JSON.stringify({ error: "Invalid report id." }), {
            status: 400,
            headers: corsHeaders,
          });
        }
        return await handlePatchIssueReport(request, env, corsHeaders, reportId);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 10: Post-quiz feedback + the queue behind it
      // -----------------------------------------------------------------
      if (request.method === "POST" && url.pathname === "/api/feedback") {
        return await handlePostFeedback(request, env, corsHeaders, await getDataVersion(env));
      }

      // Storage only, and the aggregates live on /api/stats: nothing here is
      // published as text, so the queue is for the maintainer, not the site.
      if (request.method === "GET" && url.pathname === "/api/feedback") {
        return await handleGetFeedback(request, env, corsHeaders);
      }

      // Triage: `new` -> `reviewed` -> `hidden`. Hiding removes the row from the
      // published average, so this is the one write that changes a public number.
      if (request.method === "PATCH" && url.pathname.startsWith("/api/feedback/")) {
        const feedbackId = Number(url.pathname.slice("/api/feedback/".length));
        if (!Number.isInteger(feedbackId) || feedbackId < 1) {
          return new Response(JSON.stringify({ error: "Invalid feedback id." }), {
            status: 400,
            headers: corsHeaders,
          });
        }
        return await handlePatchFeedback(request, env, corsHeaders, feedbackId);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 10b: Founding-member signup list
      // -----------------------------------------------------------------
      // Demand capture for the full launch: the public form joins the list
      // (idempotent, honeypot only), and the moderator reads or exports it.
      if (request.method === "POST" && url.pathname === "/api/founding-members") {
        return await handlePostFoundingMember(request, env, corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/founding-members") {
        return await handleGetFoundingMembers(request, env, corsHeaders);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 11: Public denomination explorer
      // -----------------------------------------------------------------
      // Read-only, no code, no scoring. Both responses are cached for five
      // minutes because the data changes when a moderator saves, not per
      // request, and the free-tier D1 allowance makes every read count.
      const publicFamiliesMatch = /^\/api\/denominations\/families$/.exec(url.pathname);
      if (publicFamiliesMatch) {
        if (request.method !== "GET") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleListPublicFamilies(env, corsHeaders);
      }

      const publicDenominationItemMatch = /^\/api\/denominations\/([A-Za-z0-9_-]{1,64})$/.exec(
        url.pathname,
      );
      if (publicDenominationItemMatch) {
        if (request.method !== "GET") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleGetPublicDenomination(
          env,
          corsHeaders,
          publicDenominationItemMatch[1],
        );
      }

      const publicDenominationMatch = /^\/api\/denominations$/.exec(url.pathname);
      if (publicDenominationMatch) {
        if (request.method !== "GET") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleListPublicDenominations(env, corsHeaders);
      }

      // -----------------------------------------------------------------
      // ENDPOINT 12: Admin denomination editor (slice 1)
      // -----------------------------------------------------------------
      // The list/detail pages and the save handler all read the same
      // shared/rules validation, so the browser and the Worker agree on what
      // "ok" means. Guarded by the same X-Admin-Code as the queues above.
      const adminDenominationMatrixMatch = /^\/api\/admin\/denominations\/matrix$/.exec(
        url.pathname,
      );
      if (adminDenominationMatrixMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method === "GET") {
          return await handleGetDenominationMatrix(env, corsHeaders, url);
        }
        if (request.method === "PATCH") {
          return await handleSaveDenominationMatrix(request, env, corsHeaders);
        }
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
          status: 405,
          headers: corsHeaders,
        });
      }

      // Import is matched before the record route: the two share a prefix and
      // the import body is a whole document with its own dry-run contract.
      const adminDenominationImportMatch =
        /^\/api\/admin\/denominations\/([A-Za-z0-9_-]{1,64})\/import$/.exec(url.pathname);
      if (adminDenominationImportMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "POST") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleImportDenomination(
          request,
          env,
          corsHeaders,
          adminDenominationImportMatch[1],
        );
      }

      const adminDenominationMatch = /^\/api\/admin\/denominations(?:\/([A-Za-z0-9_-]{1,64}))?$/.exec(
        url.pathname,
      );
      if (adminDenominationMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        const denominationId = adminDenominationMatch[1];
        if (denominationId === undefined) {
          if (request.method === "GET") {
            return await handleGetAdminDenominations(env, corsHeaders, url);
          }
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        if (request.method === "GET") {
          return await handleGetAdminDenomination(env, corsHeaders, denominationId);
        }
        if (request.method === "POST" || request.method === "PATCH") {
          return await handleSaveAdminDenomination(request, env, corsHeaders, denominationId);
        }
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
          status: 405,
          headers: corsHeaders,
        });
      }

      // -----------------------------------------------------------------
      // ENDPOINT 12: Admin question editor (slice 2) and scoring (slice 3)
      // -----------------------------------------------------------------
      // The two scoring sub-paths are matched before the question path so a
      // PATCH to .../options/:answerId/scoring or .../hidden never falls
      // through to the health check. Same X-Admin-Code gate as everything else.
      const adminOptionScoringMatch =
        /^\/api\/admin\/questions\/([A-Za-z0-9_-]{1,64})\/options\/([A-Za-z0-9_-]{1,64})\/scoring$/.exec(
          url.pathname,
        );
      if (adminOptionScoringMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "PATCH") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleSaveOptionScoring(
          request,
          env,
          corsHeaders,
          adminOptionScoringMatch[1],
          adminOptionScoringMatch[2],
        );
      }

      const adminQuestionMatrixMatch =
        /^\/api\/admin\/questions\/([A-Za-z0-9_-]{1,64})\/scoring$/.exec(url.pathname);
      if (adminQuestionMatrixMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "PATCH") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleSaveQuestionMatrix(
          request,
          env,
          corsHeaders,
          adminQuestionMatrixMatch[1],
        );
      }

      const adminHiddenMatch =
        /^\/api\/admin\/questions\/([A-Za-z0-9_-]{1,64})\/hidden$/.exec(url.pathname);
      if (adminHiddenMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "PATCH") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleSaveHiddenDimensions(request, env, corsHeaders, adminHiddenMatch[1]);
      }

      const adminQuestionImportMatch =
        /^\/api\/admin\/questions\/([A-Za-z0-9_-]{1,64})\/import$/.exec(url.pathname);
      if (adminQuestionImportMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "POST") {
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        return await handleImportQuestion(
          request,
          env,
          corsHeaders,
          adminQuestionImportMatch[1],
        );
      }

      const adminQuestionMatch = /^\/api\/admin\/questions(?:\/([A-Za-z0-9_-]{1,64}))?$/.exec(
        url.pathname,
      );
      if (adminQuestionMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        const questionId = adminQuestionMatch[1];
        if (questionId === undefined) {
          if (request.method === "GET") {
            return await handleGetAdminQuestions(env, corsHeaders, url);
          }
          if (request.method === "POST") {
            return await handleCreateAdminQuestion(request, env, corsHeaders);
          }
          return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: corsHeaders,
          });
        }
        if (request.method === "GET") {
          return await handleGetAdminQuestion(env, corsHeaders, questionId);
        }
        if (request.method === "PATCH") {
          return await handleSaveAdminQuestion(request, env, corsHeaders, questionId);
        }
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
          status: 405,
          headers: corsHeaders,
        });
      }

      // -----------------------------------------------------------------
      // ENDPOINT 13: Provenance (slice 4)
      // -----------------------------------------------------------------
      // Citations are user data: they survive re-seeds and record edits, and
      // each endpoint validates with shared/rules/provenance.js. Same
      // X-Admin-Code gate as the editors that render them.
      if (url.pathname === "/api/admin/source-refs/bulk" && request.method === "POST") {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        return await handleBulkCreateSourceRefs(request, env, corsHeaders);
      }
      const adminSourceRefItemMatch = /^\/api\/admin\/source-refs\/(\d{1,10})$/.exec(
        url.pathname,
      );
      if (adminSourceRefItemMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method === "PATCH") {
          return await handleUpdateSourceRef(
            request,
            env,
            corsHeaders,
            adminSourceRefItemMatch[1],
          );
        }
        if (request.method === "DELETE") {
          return await handleDeleteSourceRef(env, corsHeaders, adminSourceRefItemMatch[1]);
        }
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
          status: 405,
          headers: corsHeaders,
        });
      }

      const adminSourceRefMatch = /^\/api\/admin\/source-refs$/.exec(url.pathname);
      if (adminSourceRefMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method === "GET") {
          return await handleListSourceRefs(env, corsHeaders, url);
        }
        if (request.method === "POST") {
          return await handleCreateSourceRef(request, env, corsHeaders);
        }
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
          status: 405,
          headers: corsHeaders,
        });
      }

      // -----------------------------------------------------------------
      // DEFAULT: Health Check
      // -----------------------------------------------------------------
      return new Response(
        JSON.stringify({ status: "TheoCompass API Active", version: "2.0" }),
        { headers: corsHeaders, status: 200 }
      );

    } catch (error: any) {
      // The free-tier rows limit blocks every read until 00:00 UTC. It is
      // checked before the generic 500 so the frontend can explain the outage
      // instead of guessing at a broken database.
      const quota = d1QuotaScope(error);
      if (quota) {
        console.error(`D1 FREE TIER ${quota.toUpperCase()} LIMIT REACHED:`, error.message);
        return d1QuotaResponse(quota, corsHeaders);
      }

      // Logged, unlike before: this is the last place an unexpected failure is
      // visible (`wrangler tail`), and it used to return a 500 silently.
      console.error("UNHANDLED API ERROR:", error);
      return new Response(
        JSON.stringify({ error: "Database query failed", details: error.message }),
        { headers: corsHeaders, status: 500 }
      );
    }
  },
};

// =====================================================================
// HELPER: Calculate Endpoint Logic (Aligned with app.js)
// =====================================================================
async function handleCalculate(request: Request, env: Env, corsHeaders: Record<string, string>): Promise<Response> {
  try {
    const startTime = performance.now(); // <-- ADD THIS LINE
    const payload = await request.json<Record<string, UserResponse>>();
    const userAnswersArray = Object.values(payload);

    if (!userAnswersArray || userAnswersArray.length === 0) {
      return new Response(JSON.stringify({ error: "No answers provided" }), { status: 400, headers: corsHeaders });
    }

    // ==========================================
    // 1. FETCH BASELINES FROM MEMORY OR KV
    // ==========================================
    let totalD1RowsRead = 0;
    let totalD1QueryTimeMs = 0;
    
    // Check if the precomputed profiles are already warm in V8 memory
    if (!cachedProfiles) {
      console.log("Cold start: Fetching denomination_profiles from KV...");
      const kvData = await env.THEOCOMPASS_CACHE.get("denomination_profiles", "json");
      if (!kvData) {
        return new Response(JSON.stringify({ error: "Baseline data not found in KV. Run npm run kv:update-remote" }), { status: 500, headers: corsHeaders });
      }
      cachedProfiles = kvData;
    } else {
      console.log("Warm start: Using in-memory denomination_profiles.");
    }

    // We still need the scoring math/dimensions for the user's side of the calculation.
    // We will cache this in RAM too, but fetch it from D1 on cold starts.
    if (!cachedScoringData) {
      console.log("Cold start: Fetching scoring data from D1...");
      const dbStartTime = performance.now();

      // Deliberately unfiltered: this cache is shared by every request the
      // isolate serves, so it must not be narrowed to the question subset of
      // whichever user happened to warm it. `hidden_dimensions` and `questions`
      // hold one row per question, so the extra rows are cheap.
      const [scoringRes, dimensionsRes, questionsRes] = await env.DB.batch([
        env.DB.prepare(`
          SELECT s.*, a.answer_text as answertext, a.question_id as questionid 
          FROM answer_scoring s 
          LEFT JOIN answer_options a ON s.answer_id = a.id
        `),
        env.DB.prepare("SELECT * FROM hidden_dimensions"),
        env.DB.prepare("SELECT * FROM questions")
      ]);
      
      totalD1RowsRead = (scoringRes.meta?.rows_read || 0) + (dimensionsRes.meta?.rows_read || 0) + (questionsRes.meta?.rows_read || 0);
      totalD1QueryTimeMs = performance.now() - dbStartTime;

      const normalizeRow = (row: any) => {
        const normalized: any = {};
        for (const key in row) normalized[key.toLowerCase().replace(/_/g, "")] = row[key];
        return normalized;
      };

      cachedScoringData = {
        answerScoring: scoringRes.results.map(normalizeRow),
        hiddenDims: dimensionsRes.results.map(normalizeRow),
        questionData: questionsRes.results.map(normalizeRow)
      };
    }

    // Destructure our data for the calculation loop
    const { answerScoring, hiddenDims, questionData } = cachedScoringData;

    const answerMap: Record<string, any> = {};
    answerScoring.forEach((score: any) => answerMap[score.answerid] = score);

    const dimMap: Record<string, any> = {};
    hiddenDims.forEach((dim: any) => dimMap[dim.questionid] = dim);

    const qMap: Record<string, any> = {};
    questionData.forEach((q: any) => qMap[q.id] = q);

    const TC_DIMS = [
      "theolconslib", "socialconslib", "counterpromodern", "supernat", 
      "cultsepeng", "clericegal", "divhumagency", "communindiv", 
      "liturgspont", "sacramfunct", "literalcrit", "intellectexper"
    ];

    // Helpers
    const getPosture = (isSilence: boolean, sType?: string) => isSilence ? (sType === 'hostile' ? 'hostile' : 'apathetic') : 'affirmed';
    const postureFactor = (posture: string) => posture === 'affirmed' ? 1.00 : (posture === 'hostile' ? 0.75 : 0.20);
    const certAmp = (C: number) => 1 + (C / 3);
    // T_amp_side(T) lives in shared/rules/axis-scores.js (F17): 0.625 slope,
    // matching the methodology and the precompute engine.
    const tolAmp = toleranceImportance;
    const importanceSide = (p: string, C: number, T: number) => postureFactor(p) * tolAmp(T) * certAmp(C);
    const baseWeight = (priority: number) => Math.pow((priority || 5) / 10, 3);

    // FIX: String to Number Converters
    const parseCertainty = (c: any) => {
      const str = String(c || "").toLowerCase();
      if (str.includes('certain')) return 3;
      if (str.includes('pretty')) return 2;
      if (str.includes('leaning')) return 1;
      return 0; // 'not sure'
    };

    const parseTolerance = (t: any) => {
      const str = String(t || "").toLowerCase();
      if (str.includes('accept')) return 4; 
      if (str.includes('charitable')) return 3;
      if (str.includes('discern')) return 2;
      if (str.includes('opposed')) return 1;
      return 0; // 'salvation issue'
    };

// USE ALL DENOMINATIONS FROM THE KV CACHE
const activeDenominations = Object.values(cachedProfiles.denominations);
const familyProfiles = cachedProfiles.families;

const dimToCacheMap: Record<string, string> = {
    "theolconslib": "Theol_Cons_Lib",
    "socialconslib": "Social_Cons_Lib",
    "counterpromodern": "Counter_Pro_Modern",
    "supernat": "Super_Nat",
    "cultsepeng": "Cult_Sep_Eng",
    "clericegal": "Cleric_Egal",
    "divhumagency": "Div_Hum_Agency",
    "communindiv": "Commun_Indiv",
    "liturgspont": "Liturg_Spont",
    "sacramfunct": "Sacram_Funct",
    "literalcrit": "Literal_Crit",
    "intellectexper": "Intellect_Exper"
};

// 1. PRE-CALCULATE USER PROFILE (OUTSIDE THE LOOP)
const userProfile = new Map();

userAnswersArray.forEach((userAns) => {
    const qid = userAns.questionId;
    const qMeta = qMap[qid];
    const qDims = dimMap[qid];
    if (!qMeta || !qDims) return;

    const priority = Number(qMeta.priorityscore || qMeta.priority_score || 5);
    const bw = baseWeight(priority);
    const uPosture = getPosture(userAns.isSilence, userAns.silenceType);
    
    // Force strict silence injections
    let uC = userAns.certainty;
    let uT = userAns.tolerance;
    if (uPosture === 'apathetic') { uC = 0; uT = 2; }
    else if (uPosture === 'hostile') { uC = 3; uT = 1; }

    const uImp = importanceSide(uPosture, uC, uT);

    const relevantDims = TC_DIMS.filter(dim => {
        const val = Number(qDims[dim]);
        return !isNaN(val) && val > 0;
    });
    if (relevantDims.length === 0) return;

    // Pre-calculate user Z-values and dimension weights.
    // Phase 0.1: a question can carry several selections. Each dimension keeps
    // one Z per selection so the scoring loop can apply the denomination's
    // schism math to every selection, then drag across the selections too.
    //
    // A silenced question scores no selection, but it must still count in the
    // weighted average (every axis neutral), exactly as it did before
    // multi-select -- `scoredViewIds` gives it that one neutral slot. Iterating
    // `resolveAnswerIds` here instead would silently drop the question.
    const viewIds = scoredViewIds(userAns);
    const processedDims = relevantDims.map((dim) => {
        const dimW = (Number(qDims[dim]) / 100) * bw;
        const zA = viewIds.map((answerId) => {
            const raw = (answerMap[answerId] && answerMap[answerId][dim] != null)
                ? Number(answerMap[answerId][dim])
                : NEUTRAL_AXIS_VALUE;
            return isNaN(raw) ? NEUTRAL_AXIS_VALUE : raw;
        });
        return { dim, dimW, cacheDimKey: dimToCacheMap[dim], zA };
    });

    userProfile.set(qid, { bw, uPosture, uC, uT, uImp, processedDims, ids: viewIds });
});

// 2. LOOP DENOMINATIONS (NOW LIGHTWEIGHT)
const results = activeDenominations.map((denom: any) => {
    let weightedSum = 0;
    let totalWeight = 0;
    
    const denomId = denom.denomination.id;
    const denomStats = denom.perQuestion || {};

    // Loop directly over the pre-calculated user profile
    for (const [qid, uData] of userProfile.entries()) {
        const dStats = denomStats[qid] || {};
        const dAnswered = dStats.answered || false;
        // A stored silence is not an unanswered row: the precomputed profile
        // carries its posture (apathetic or hostile) and its stored C/T.
        // Profiles without a posture fall back to the old default.
        const dPosture = dStats.posture || (dAnswered ? 'affirmed' : 'apathetic');

        const dC = dStats.C ?? 0;
        const dT = dStats.T ?? 2;
        const dImp = importanceSide(dPosture, dC, dT);
        const effW = uData.bw * ((uData.uImp + dImp) / 2);

        let silenceCase = 0;
        if (uData.uPosture !== 'affirmed' && dPosture !== 'affirmed') silenceCase = 3;
        else if (uData.uPosture !== 'affirmed' || dPosture !== 'affirmed') {
            const silentSide = uData.uPosture !== 'affirmed' ? uData.uPosture : dPosture;
            silenceCase = silentSide === 'hostile' ? 2 : 1;
        }

        const splitCount = dAnswered ? (dStats.splitCount || 1) : 1;

        // Per-question terms that do not depend on which view is being read.
        const cAmp = 1 + ((uData.uC + dC) / 6);
        // Corrected tAmp formula according to Methodology Math
        const tAmp = 0.5 + (((4 - uData.uT) + (4 - dT)) * 2.5 / 8) + (Math.abs(uData.uT - dT) / 8);
        const dPost = 5 * (Math.abs(uData.uC - dC) + Math.abs(uData.uT - dT));

        let silenceDim = 0;
        let rejectPenalty = 0;
        if (silenceCase === 3) silenceDim = 0;
        else if (silenceCase === 1) silenceDim = 50;
        else if (silenceCase === 2) {
            silenceDim = 50;
            rejectPenalty = 10 * ((uData.uImp + dImp) / 2);
        }

        // Schism drag for the denomination's accepted views (unchanged math).
        const fB = schismFactor(dC, dT, splitCount);
        const selectionScores = [];

        // Phase 0.1: mirror that math for the user's own selections. Each
        // selection is scored against every branch exactly once, so the answer
        // to "a denomination with two views" is untouched for a single-answer
        // user, and a multi-select user is measured against the whole set.
        for (let s = 0; s < uData.ids.length; s++) {
            const subScores = [];

            for (let i = 0; i < splitCount; i++) {
                let dimWeightedSum = 0;
                let dimTotalWeight = 0;

                for (const pd of uData.processedDims) {
                    let zB = NEUTRAL_AXIS_VALUE;
                    if (dAnswered && dStats.dimensions && dStats.dimensions[pd.cacheDimKey]) {
                        zB = dStats.dimensions[pd.cacheDimKey].values[i];
                    }
                    const finalZB = (isNaN(zB) || zB === null || zB === undefined) ? NEUTRAL_AXIS_VALUE : zB;
                    const zA = pd.zA[s];

                    const dDim = silenceCase === 0 ? Math.abs(zA - finalZB) : silenceDim;

                    const totalDist = (dDim * cAmp * tAmp) + dPost + rejectPenalty;
                    const ceiling = Math.max(dDim * 6.0 + 35, 215);
                    const sim = Math.max(0, Math.min(100, 100 * (1 - (totalDist / ceiling))));

                    dimWeightedSum += sim * pd.dimW;
                    dimTotalWeight += pd.dimW;
                }

                if (dimTotalWeight > 0) subScores.push(dimWeightedSum / dimTotalWeight);
            }

            const perSelection = applySplitDrag(subScores, fB);
            if (perSelection) selectionScores.push(perSelection.score);
        }

        // F_A was hard-coded to 0 while the user could only give one answer.
        const fA = schismFactor(uData.uC, uData.uT, uData.ids.length);
        const questionScore = applySplitDrag(selectionScores, fA);

        if (questionScore) {
            weightedSum += questionScore.score * effW;
            totalWeight += effW;
        }
    }

    const meta = denom.denomination;
    return {
        id: denomId,
        name: meta.name || meta.denominationname || "Unknown Denomination",
        family: meta.family || "Unknown",
        matchPercentage: totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(2)) : 0,
        description: meta.description || meta.shortdescription || "No description available for this tradition.",
        foundedyear: meta.founded || meta.foundedyear || "",
        regionorigin: meta.region || meta.regionorigin || ""
    };
});

results.sort((a: any, b: any) => b.matchPercentage - a.matchPercentage);

    // --- 2.5 CALCULATE FAMILY MATCHES ---
    const familyMap = new Map<string, any>();

    results.forEach((denom: any) => {
      const familyName = denom.family;
      if (!familyName || familyName === "Unknown") return;
      
      if (!familyMap.has(familyName)) {
        familyMap.set(familyName, {
          family: familyName,
          denominations: [],
          totalScore: 0,
          count: 0
        });
      }
      const fData = familyMap.get(familyName);
      fData.denominations.push(denom);
      fData.totalScore += denom.matchPercentage;
      fData.count += 1;
    });

    const familyMatches = Array.from(familyMap.values()).map(f => {
      const avgMatch = f.totalScore / f.count;
      f.denominations.sort((a: any, b: any) => b.matchPercentage - a.matchPercentage);
      
      const fProfile = familyProfiles[f.family] || {};
      const fCoords = fProfile.coordinates?.quick || {};
      const fMeta = fProfile.metadata || {}; // Extract the metadata

      return {
        family: f.family,
        matchPercentage: Number(avgMatch.toFixed(2)),
        topDenomination: f.denominations[0],
        allDenominations: f.denominations,
        coordinates: fCoords,
        // Pass metadata to frontend
        description: fMeta.description || "No description available for this family.",
        founded: fMeta.founded || "",
        origin: fMeta.region || "",
        members: fMeta.members || ""
      };
    });

    // Sort families by highest average match
    familyMatches.sort((a, b) => b.matchPercentage - a.matchPercentage);

    // Return the FULL ranked list (all denominations) so the client can filter
    // (e.g. "active only") and still re-rank / refill the visible top 10. This
    // also powers a future premium "full ranking" view.
    const allMatches = results;

    // ==========================================
    // CALCULATE USER'S THEOLOGICAL FINGERPRINT
    // ==========================================
    const userDimCoords: Record<string, number> = {};
    
    // 1. Calculate the 12 Primary Dimensions
    TC_DIMS.forEach(dim => {
      let dimWeightedSum = 0;
      let dimTotalWeight = 0;

      userAnswersArray.forEach(userAns => {
        const qid = userAns.questionId;
        const qMeta = qMap[qid];
        const qDims = dimMap[qid];
        
        // Skip if missing data or dimension isn't relevant to this question
        if (!qMeta || !qDims || !(Number(qDims[dim]) > 0)) return;

        const priority = Number(qMeta.priorityscore || qMeta.priority_score || 5);
        const bw = baseWeight(priority);
        const dimWLin = (Number(qDims[dim]) / 100) * bw;

        const uPosture = getPosture(userAns.isSilence, userAns.silenceType);
        
        // Skip dimensions if the user was silent/apathetic/hostile 
        // (we only plot affirmed stances for coordinates)
        if (uPosture !== 'affirmed') return;

        // Phase 0.1: a question may carry several selections. Plot their mean
        // position, but keep one weight per question, so ticking extra options
        // cannot inflate this question's pull on the fingerprint.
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
        const postureW = postureFactor(uPosture) * tolAmp(userAns.tolerance) * certAmp(userAns.certainty);
        const w = dimWLin * postureW;

        dimWeightedSum += (dimScore * w);
        dimTotalWeight += w;
      });

      userDimCoords[dim] = dimTotalWeight > 0 ? Number((dimWeightedSum / dimTotalWeight).toFixed(1)) : 50;
    });

// 2. Calculate the 13th Axis: Tolerance Score
//     The arithmetic lives in shared/rules/axis-scores.js, the same module the
//     precompute engine imports for the denomination calibration CSV.
console.log("--- STARTING TOLERANCE CALC ---");

const tolAxis = computeToleranceAxis(
  userAnswersArray.map(userAns => {
    const convinced = getPosture(userAns.isSilence, userAns.silenceType) === 'affirmed';
    const cVal = Number(userAns.certainty ?? 2);
    const tVal = Number(userAns.tolerance ?? 2);
    if (convinced) {
      console.log(`QID: ${userAns.questionId} | C: ${cVal} | T: ${tVal}`);
    }
    return { certainty: cVal, tolerance: tVal, isSilence: !convinced };
  })
);

const userTolerance = tolAxis.score;
if (tolAxis.totalWeight > 0) {
  console.log(`FINAL TOLERANCE -> Sum: ${tolAxis.weightedSum.toFixed(2)} | Weight: ${tolAxis.totalWeight.toFixed(2)} | Score: ${userTolerance}`);
}

// 2b. Calculate the 14th Axis: Certainty Score (0-3 scale mapped to 0-100)
//     Affirmed-only weighted mean of the user's C values -- the same shape the
//     precompute engine uses for denominations (computeCertaintyScore in
//     scripts/build_precomputed.js), so user and tradition are comparable.
const certAxis = computeCertaintyAxis(
  userAnswersArray.map(userAns => ({
    certainty: Number(userAns.certainty ?? 2),
    tolerance: Number(userAns.tolerance ?? 2),
    isSilence: userAns.isSilence,
  }))
);

const userCertainty = certAxis.score;
console.log(`FINAL CERTAINTY -> Sum: ${certAxis.weightedSum.toFixed(2)} | Weight: ${certAxis.totalWeight.toFixed(2)} | Samples: ${certAxis.count} | Score: ${userCertainty}`);

// ==========================================
// 3. GENERATE USER THEOLOGICAL LABELS
// ==========================================
console.log("=== GENERATING USER LABELS ===");
const theologicalLabels: any[] = [];

const affirmedAnswers = userAnswersArray.filter(ans => !ans.isSilence);
console.log("Affirmed answers count:", affirmedAnswers.length);

// Phase 0.1: expand each affirmed question into its individual selections, so
// affirming two options yields two labels. Certainty and tolerance stay those
// of the question the label came from.
const labelRequests = affirmedAnswers.flatMap(ans =>
  resolveAnswerIds(ans)
    .filter(answerId => answerId !== "")
    .map(answerId => ({ answerId, ans }))
);

if (labelRequests.length === 0) {
  console.log("No affirmed answers - no labels generated");
} else {
  const userAnswerIds = labelRequests.map(req => req.answerId);
  console.log("Fetching labels for first 3 answer IDs:", userAnswerIds.slice(0, 3));

  // Query answer_options for labels and descriptions
  const labelRes = await env.DB.prepare(`
    SELECT id, theological_label, description 
    FROM answer_options 
    WHERE id IN (${userAnswerIds.map(() => '?').join(',')})
  `).bind(...userAnswerIds).all();

  console.log("Label query returned:", labelRes.results.length, "rows");

  const labelMap: Record<string, { label: string, desc: string }> = {};
  labelRes.results.forEach((row: any) => {
    const label = row.theological_label?.trim();
    if (label && label !== "N/A") {
      labelMap[row.id] = { label, desc: row.description || "" };
    }
  });

  // Build final labels array
  labelRequests.forEach(({ answerId, ans }) => {
    const data = labelMap[answerId];
    if (data) {
      theologicalLabels.push({
        label: data.label,
        desc: data.desc,
        category: qMap[ans.questionId]?.categorycode || "GEN",
        certainty: Number(ans.certainty ?? 2),
        tolerance: Number(ans.tolerance ?? 2),
        questionId: ans.questionId
      });
    }
  });


  console.log("Valid labels found:", Object.keys(labelMap).length);
}

    // 4. Return the response
    const endTime = performance.now();
    const computeTimeMs = (endTime - startTime).toFixed(2);

    console.log(`[Metrics] Math CPU Time: ${computeTimeMs}ms | D1 Rows Read: ${totalD1RowsRead} | D1 Query Time: ${totalD1QueryTimeMs}ms`);

    // Merge the custom metrics into your existing corsHeaders for this specific response
    const responseHeaders = {
    ...corsHeaders,
    "X-Compute-Time-ms": computeTimeMs.toString(),
    "X-D1-Rows-Read": totalD1RowsRead.toString(),
    "X-D1-Query-Time-ms": totalD1QueryTimeMs.toString()
    };


    return new Response(JSON.stringify({
      status: "success",
      dataVersion: await getDataVersion(env),
      matches: allMatches,
      familyMatches: familyMatches,
      userDimCoords: userDimCoords,
      userTolerance: userTolerance,
      userCertainty: userCertainty,
      userLabels: theologicalLabels
    }), {
      status: 200,
      headers: responseHeaders // Use the new merged headers here
    });

  } catch (error: any) {

    // Same free-tier check as the router: a calculate request is the most
    // visible casualty of a depleted allowance (the results view would spin
    // forever), so it must answer 503 rather than a generic 500.
    const quota = d1QuotaScope(error);
    if (quota) {
      console.error(`D1 FREE TIER ${quota.toUpperCase()} LIMIT REACHED (calculate):`, error.message);
      return d1QuotaResponse(quota, corsHeaders);
    }

    console.error("CALCULATION ERROR:", error);
    return new Response(JSON.stringify({ error: "Failed to process calculate request", details: error.message }), { status: 500, headers: corsHeaders });
  }
}
