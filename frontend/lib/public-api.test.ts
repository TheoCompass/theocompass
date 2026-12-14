import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "./http.ts";
import { fetchPublicFamilies } from "./public-api.ts";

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

test("fetchPublicFamilies reads the anonymous families route without caching", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test/";
  const families = [{ family: "Evangelical", count: 3, active_count: 2, approx_members: 1000, description: null }];
  stub(() => json({ ok: true, families }));

  const result = await fetchPublicFamilies();
  assert.deepEqual(result, families);
  assert.equal(calls[0].url, "https://api.example.test/api/denominations/families");
  assert.equal(calls[0].init.cache, "no-store");
});

test("fetchPublicFamilies keeps the friendly HTTP message and the shape message", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  stub(() => json({ error: "quota exceeded" }, 503));
  await assert.rejects(
    fetchPublicFamilies(),
    (error: unknown) => error instanceof Error && error.message === "The family list answered HTTP 503."
  );

  stub(() => json({ ok: true, families: [{ family: "Evangelical", count: "three" }] }));
  await assert.rejects(
    fetchPublicFamilies(),
    (error: unknown) => error instanceof Error && error.message === "The family list came back in a shape this page does not know."
  );

  stub(() => json({ ok: false, families: [] }));
  await assert.rejects(
    fetchPublicFamilies(),
    (error: unknown) => error instanceof Error && error.message === "The family list came back in a shape this page does not know."
  );

  stub(() => {
    throw new TypeError("fetch failed");
  });
  await assert.rejects(
    fetchPublicFamilies(),
    (error: unknown) => error instanceof ApiError && error.code === "network"
  );
});
