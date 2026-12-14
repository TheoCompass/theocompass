import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ApiError, CODE_REFUSED_MESSAGE, CodeRefusedError } from "../../../../lib/http.ts";
import { RuleErrors, fetchQuestions, saveQuestion } from "./_api.ts";

const originalFetch = globalThis.fetch;
const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

interface Call {
  url: string;
  init: RequestInit;
}

let calls: Call[] = [];

function stub(handler: (call: Call) => Response | Promise<Response>): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  calls = [];
});

const finding = { row: 2, column: "axes", rule: "R-SCORE", message: "Axis sum must be 100." };

test("fetchQuestions sends the code, filter and limit, and returns the worker body", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  const list = { ok: true, filter: "needs-scoring", limit: 50, total: 0, categories: [], axis_keys: [], data: [] };
  stub(() => json(list));

  const result = await fetchQuestions("mod-code", "needs-scoring", 50);
  assert.equal(result.total, 0);
  assert.equal(calls[0].url, "https://api.example.test/api/admin/questions?filter=needs-scoring&limit=50");
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "mod-code");
});

test("a validation rejection becomes RuleErrors carrying the worker's findings", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "Scoring is invalid.", errors: [finding], warnings: [] }, 422));

  await assert.rejects(
    saveQuestion("mod-code", "q/1", {
      full_text: "A question",
      category_code: "authority",
      priority_score: 1,
      include_quick: 1,
      include_standard: 0,
      include_deep: 0,
      display_order_quick: 1,
      display_order_standard: null,
      display_order_deep: null,
      options: [],
    }),
    (error: unknown) => {
      assert.ok(error instanceof RuleErrors);
      assert.equal(error.message, "Axis sum must be 100.");
      assert.deepEqual(error.errors, [finding]);
      assert.deepEqual(error.warnings, []);
      return true;
    }
  );
  assert.equal(calls[0].init.method, "PATCH");
  assert.equal(calls[0].url, "https://api.example.test/api/admin/questions/q%2F1");
  assert.equal(JSON.parse(String(calls[0].init.body)).full_text, "A question");
});

test("a refused code is a typed CodeRefusedError, not a validation error", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "nope", errors: [finding] }, 401));

  await assert.rejects(fetchQuestions("old-code", "all"), (error: unknown) => {
    assert.ok(error instanceof CodeRefusedError);
    assert.equal(error.message, CODE_REFUSED_MESSAGE);
    return true;
  });
});

test("other failures keep the server's message or the shared HTTP fallback", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "D1 is unavailable." }, 500));
  await assert.rejects(
    fetchQuestions("mod-code", "all"),
    (error: unknown) => error instanceof ApiError && error.message === "D1 is unavailable." && error.status === 500
  );

  stub(() => json({}, 502));
  await assert.rejects(
    fetchQuestions("mod-code", "all"),
    (error: unknown) => error instanceof ApiError && error.message === "The request failed (HTTP 502)"
  );

  stub(() => new Response("", { status: 200 }));
  await assert.rejects(
    fetchQuestions("mod-code", "all"),
    (error: unknown) => error instanceof ApiError && error.message === "The response was empty."
  );
});
