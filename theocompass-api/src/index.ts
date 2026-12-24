import { handleGetAdminDenomination, handleGetAdminDenominations, handleImportDenomination, handleSaveAdminDenomination } from "./admin-denominations";
import { handleCreateAdminQuestion, handleGetAdminQuestion, handleGetAdminQuestions, handleImportQuestion, handleSaveAdminQuestion, handleSaveHiddenDimensions, handleSaveOptionScoring, handleSaveQuestionMatrix } from "./admin-questions";
import { handleBulkCreateSourceRefs, handleCreateSourceRef, handleDeleteSourceRef, handleListSourceRefs, handleUpdateSourceRef } from "./admin-source-refs";
import { handleGetDenominationMatrix, handleSaveDenominationMatrix } from "./admin-denomination-matrix";
import type { Env } from "./api-types";
import { d1QuotaResponse, d1QuotaScope } from "./d1-errors";
import { methodNotAllowed } from "./http";
import { handlePublicRoutes } from "./index-public-routes";
import { adminGate } from "./roadmap";
export type { Env, UserResponse } from "./api-types";
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Admin-Code, X-Dev-Tools-Code, X-Compute-Time-ms, X-D1-Rows-Read, X-D1-Query-Time-ms",
      "Access-Control-Expose-Headers": "X-Compute-Time-ms, X-D1-Rows-Read, X-D1-Query-Time-ms, Retry-After",
      "Content-Type": "application/json",
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }
    try {
      const publicResponse = await handlePublicRoutes(request, env, ctx, url, corsHeaders);
      if (publicResponse) return publicResponse;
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
        return methodNotAllowed(corsHeaders);
      }
      const adminDenominationImportMatch =
        /^\/api\/admin\/denominations\/([A-Za-z0-9_-]{1,64})\/import$/.exec(url.pathname);
      if (adminDenominationImportMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "POST") {
          return methodNotAllowed(corsHeaders);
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
          return methodNotAllowed(corsHeaders);
        }
        if (request.method === "GET") {
          return await handleGetAdminDenomination(env, corsHeaders, denominationId);
        }
        if (request.method === "POST" || request.method === "PATCH") {
          return await handleSaveAdminDenomination(request, env, corsHeaders, denominationId);
        }
        return methodNotAllowed(corsHeaders);
      }
      const adminOptionScoringMatch =
        /^\/api\/admin\/questions\/([A-Za-z0-9_-]{1,64})\/options\/([A-Za-z0-9_-]{1,64})\/scoring$/.exec(
          url.pathname,
        );
      if (adminOptionScoringMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "PATCH") {
          return methodNotAllowed(corsHeaders);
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
          return methodNotAllowed(corsHeaders);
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
          return methodNotAllowed(corsHeaders);
        }
        return await handleSaveHiddenDimensions(request, env, corsHeaders, adminHiddenMatch[1]);
      }
      const adminQuestionImportMatch =
        /^\/api\/admin\/questions\/([A-Za-z0-9_-]{1,64})\/import$/.exec(url.pathname);
      if (adminQuestionImportMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method !== "POST") {
          return methodNotAllowed(corsHeaders);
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
          return methodNotAllowed(corsHeaders);
        }
        if (request.method === "GET") {
          return await handleGetAdminQuestion(env, corsHeaders, questionId);
        }
        if (request.method === "PATCH") {
          return await handleSaveAdminQuestion(request, env, corsHeaders, questionId);
        }
        return methodNotAllowed(corsHeaders);
      }
      const adminSourceRefsBulkMatch = /^\/api\/admin\/source-refs\/bulk$/.exec(url.pathname);
      if (adminSourceRefsBulkMatch) {
        const denied = adminGate(request, env, corsHeaders);
        if (denied) return denied;
        if (request.method === "POST") {
          return await handleBulkCreateSourceRefs(request, env, corsHeaders);
        }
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
        return methodNotAllowed(corsHeaders);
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
        return methodNotAllowed(corsHeaders);
      }
      return new Response(
        JSON.stringify({ status: "TheoCompass API Active", version: "2.0" }),
        { headers: corsHeaders, status: 200 },
      );
    } catch (error: unknown) {
      const details = (error as { message?: string }).message;
      const quota = d1QuotaScope(error);
      if (quota) {
        console.error(`D1 FREE TIER ${quota.toUpperCase()} LIMIT REACHED:`, details);
        return d1QuotaResponse(quota, corsHeaders);
      }
      console.error("UNHANDLED API ERROR:", error);
      return new Response(
        JSON.stringify({ error: "Database query failed", details }),
        { headers: corsHeaders, status: 500 },
      );
    }
  },
};
