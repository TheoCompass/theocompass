import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  fetchPublicDenomination,
  fetchPublicDenominations,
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

test("fetchPublicDenominations reads without caching and validates the envelope", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  const rows = [{ id: "baptists", name: "Baptists", family: "Evangelical", region_origin: null, founded_year: null, is_active: 1, short_description: "..." }];
  stub(() => json({ ok: true, denominations: rows }));

  const result = await fetchPublicDenominations();
  assert.deepEqual(result, rows);
  assert.equal(calls[0].url, "https://api.example.test/api/denominations");
  assert.equal(calls[0].init.cache, "no-store");

  stub(() => json({ error: "down" }, 502));
  await assert.rejects(
    fetchPublicDenominations(),
    (error: unknown) => error instanceof Error && error.message === "The traditions list answered HTTP 502."
  );

  stub(() => json({ ok: true, denominations: "not an array" }));
  await assert.rejects(
    fetchPublicDenominations(),
    (error: unknown) => error instanceof Error && error.message === "The traditions list came back in a shape this page does not know."
  );
});

test("fetchPublicDenomination returns the record, null on 404, and maps other failures", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  const record = { id: "some-tradition", name: "Some Tradition", family: "Evangelical", description: null, founded_year: null, region_origin: null, est_members_global: null, is_active: 0 as const, stances: [], categories: [] };
  stub(() => json({ ok: true, denomination: record }));

  const result = await fetchPublicDenomination("some tradition");
  assert.deepEqual(result, record);
  assert.equal(calls[0].url, "https://api.example.test/api/denominations/some%20tradition");
  assert.equal(calls[0].init.cache, "no-store");

  stub(() => json({ error: "No such tradition." }, 404));
  assert.equal(await fetchPublicDenomination("missing-one"), null);

  stub(() => json({ error: "down" }, 500));
  await assert.rejects(
    fetchPublicDenomination("broken-one"),
    (error: unknown) => error instanceof Error && error.message === "That tradition answered HTTP 500."
  );

  stub(() => json({ ok: true }));
  await assert.rejects(
    fetchPublicDenomination("shapeless-one"),
    (error: unknown) => error instanceof Error && error.message === "That tradition came back in a shape this page does not know."
  );
});
