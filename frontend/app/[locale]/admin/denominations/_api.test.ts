import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ApiError, CODE_REFUSED_MESSAGE, CodeRefusedError } from "../../../../lib/http.ts";
import {
  MatrixRuleErrors,
  RuleErrors,
  fetchDenomination,
  fetchDenominationMatrix,
  fetchDenominations,
  saveDenomination,
  saveDenominationMatrix,
  type MatrixFilter,
} from "./_api.ts";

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

const filter: MatrixFilter = {
  mode: "quick",
  category: "",
  qtext: "",
  active: true,
  family: "",
  name: "",
  denomination: "",
};

const cellError = { denomination_id: "d1", question_id: "q1", rule: "MATRIX-1", message: "Unknown option." };
const rowError = { row: 3, column: "name", rule: "R-NAME", message: "A name is required." };

test("fetchDenominations and fetchDenomination carry the code on the shared path", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ ok: true, data: [], total: 0 }));
  await fetchDenominations("mod-code", "missing_quick");
  assert.equal(calls[0].url, "https://api.example.test/api/admin/denominations?filter=missing_quick&limit=250");
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "mod-code");

  stub(() => json({ ok: true, data: { denomination: { id: "d 1" } } }));
  await fetchDenomination("mod-code", "d 1");
  assert.equal(calls[1].url, "https://api.example.test/api/admin/denominations/d%201");
});

test("a validation rejection becomes RuleErrors with the worker's findings", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "Invalid.", errors: [rowError] }, 422));

  await assert.rejects(
    saveDenomination("mod-code", "d1", "PATCH", {
      name: "",
      family: "Evangelical",
      is_active: true,
      founded_year: null,
      region_origin: null,
      description: null,
      est_members_global: null,
      answers: [],
    }),
    (error: unknown) => {
      assert.ok(error instanceof RuleErrors);
      assert.equal(error.message, "A name is required.");
      assert.deepEqual(error.errors, [rowError]);
      return true;
    }
  );
  assert.equal(calls[0].init.method, "PATCH");
  assert.equal(calls[0].url, "https://api.example.test/api/admin/denominations/d1");
});

test("a refused code is a typed CodeRefusedError, not a validation error", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "nope", errors: [rowError] }, 401));

  await assert.rejects(fetchDenominations("old-code", "all"), (error: unknown) => {
    assert.ok(error instanceof CodeRefusedError);
    assert.equal(error.message, CODE_REFUSED_MESSAGE);
    return true;
  });
});

test("the matrix read and write use the shared transport and keep their error types", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ ok: true, filter, rows: [], columns: [], cells: [], options: {}, families: [], categories: [], warnings: [] }));

  await fetchDenominationMatrix("mod-code", { ...filter, denomination: "d 1", category: "authority" });
  assert.equal(
    calls[0].url,
    "https://api.example.test/api/admin/denominations/matrix?mode=quick&active=1&category=authority&denomination=d+1"
  );
  assert.equal(new Headers(calls[0].init.headers).get("X-Admin-Code"), "mod-code");

  stub(() => json({ updated: 2, warnings: [{ denomination_id: "d1", question_id: "q1", answer_text: "x", rule: "M-W", message: "unmatched" }] }));
  const change = { denomination_id: "d1", question_id: "q1", option_id: "a1", certainty: "Certain", tolerance: "Discerning" };
  const result = await saveDenominationMatrix("mod-code", [change], { ...filter, active: false });
  assert.equal(result.updated, 2);
  assert.equal(result.warnings.length, 1);
  assert.equal(calls[1].url, "https://api.example.test/api/admin/denominations/matrix");
  assert.equal(calls[1].init.method, "PATCH");
  assert.equal(new Headers(calls[1].init.headers).get("X-Admin-Code"), "mod-code");
  assert.deepEqual(JSON.parse(String(calls[1].init.body)), { changes: [change], filter: { ...filter, active: false } });

  stub(() => json({ error: "Unknown option.", errors: [cellError] }, 422));
  await assert.rejects(
    saveDenominationMatrix("mod-code", [change], filter),
    (error: unknown) => {
      assert.ok(error instanceof MatrixRuleErrors);
      assert.equal(error.message, "Unknown option.");
      assert.deepEqual(error.errors, [cellError]);
      return true;
    }
  );

  stub(() => json({ error: "nope", errors: [cellError] }, 401));
  await assert.rejects(saveDenominationMatrix("old-code", [change], filter), (error: unknown) => {
    assert.ok(error instanceof CodeRefusedError);
    return true;
  });
});

test("other failures keep the server's message or the shared HTTP fallback", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "D1 is unavailable." }, 500));
  await assert.rejects(
    fetchDenominations("mod-code", "all"),
    (error: unknown) => error instanceof ApiError && error.message === "D1 is unavailable." && error.status === 500
  );

  stub(() => json({}, 502));
  await assert.rejects(
    saveDenominationMatrix("mod-code", [], filter),
    (error: unknown) => error instanceof ApiError && error.message === "The save failed (HTTP 502)"
  );

  stub(() => new Response("", { status: 200 }));
  await assert.rejects(
    fetchDenominations("mod-code", "all"),
    (error: unknown) => error instanceof ApiError && error.message === "The response was empty."
  );
});
