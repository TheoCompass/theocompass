import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ApiConfigError, getApiUrl } from "./api-base.ts";
import {
  ApiError,
  CODE_REFUSED_MESSAGE,
  CodeRefusedError,
  DEFAULT_TIMEOUT_MS,
  isCodeRefused,
  isNetworkError,
  request,
} from "./http.ts";
import { isD1LimitError } from "./d1-limit.ts";

const originalFetch = globalThis.fetch;
const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

function setApiUrl(value: string | undefined): void {
  if (value === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = value;
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  setApiUrl(originalApiUrl);
});

test("the base URL is required and loses any trailing slash", () => {
  setApiUrl(undefined);
  assert.throws(() => getApiUrl(), ApiConfigError);

  setApiUrl("   ");
  assert.throws(() => getApiUrl(), ApiConfigError);

  setApiUrl("https://api.example.test///");
  assert.equal(getApiUrl(), "https://api.example.test");
});

test("request prefixes the base URL, parses the body, and sends the moderator header", async () => {
  setApiUrl("https://api.example.test/");
  let seen: { url: string; init: RequestInit } | null = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen = { url: String(input), init: init ?? {} };
    return jsonResponse({ ok: true });
  }) as typeof fetch;

  const result = await request<{ ok: boolean }>(
    "/api/test",
    { method: "POST", body: JSON.stringify({ a: 1 }) },
    { adminCode: "secret" }
  );

  assert.deepEqual(result, { ok: true });
  assert.equal(seen!.url, "https://api.example.test/api/test");
  const headers = new Headers(seen!.init.headers);
  assert.equal(headers.get("Accept"), "application/json");
  assert.equal(headers.get("X-Admin-Code"), "secret");
  assert.equal(headers.get("Content-Type"), "application/json");
  assert.ok(seen!.init.signal instanceof AbortSignal);
  assert.equal(DEFAULT_TIMEOUT_MS, 10_000);
});

test("a failed response prefers the server's error text, else the fallback with its status", async () => {
  setApiUrl("https://api.example.test");
  globalThis.fetch = async () => jsonResponse({ error: "That row already exists." }, 422);

  await assert.rejects(request("/api/x"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "http");
    assert.equal(error.status, 422);
    assert.equal(error.message, "That row already exists.");
    assert.deepEqual(error.body, { error: "That row already exists." });
    return true;
  });

  globalThis.fetch = async () => jsonResponse({}, 500);
  await assert.rejects(
    request("/api/x", {}, { fallback: "Save failed" }),
    (error: unknown) => error instanceof ApiError && error.message === "Save failed (HTTP 500)"
  );
});

test("a 401 on an admin call is a CodeRefusedError, not a message to compare", async () => {
  setApiUrl("https://api.example.test");
  globalThis.fetch = async () => jsonResponse({ error: "nope" }, 401);

  await assert.rejects(
    request("/api/admin/questions", {}, { adminCode: "wrong" }),
    (error: unknown) => {
      assert.ok(error instanceof CodeRefusedError);
      assert.ok(isCodeRefused(error));
      assert.equal(error.code, "code_refused");
      assert.equal(error.status, 401);
      assert.equal(error.message, CODE_REFUSED_MESSAGE);
      return true;
    }
  );

  // Without a moderator code a 401 is an ordinary failed HTTP call.
  await assert.rejects(request("/api/questions"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "http");
    assert.equal(isCodeRefused(error), false);
    return true;
  });
});

test("the daily quota error arrives as D1LimitError, never wrapped", async () => {
  setApiUrl("https://api.example.test");
  globalThis.fetch = async () =>
    jsonResponse(
      { code: "D1_LIMIT_REACHED", scope: "read", resetAt: "2026-12-15T00:00:00.000Z" },
      503,
      { "Retry-After": "30" }
    );

  await assert.rejects(request("/api/questions?mode=quick"), (error: unknown) => {
    assert.ok(isD1LimitError(error));
    assert.equal(error.scope, "read");
    assert.equal(error.retryAfterSeconds, 30);
    return true;
  });
});

test("a malformed or empty success body is a malformed ApiError carrying the status", async () => {
  setApiUrl("https://api.example.test");

  globalThis.fetch = async () => new Response("not json", { status: 200 });
  await assert.rejects(request("/api/x"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "malformed");
    assert.equal(error.status, 200);
    assert.equal(error.message, "The server's response could not be read.");
    return true;
  });

  globalThis.fetch = async () => new Response("", { status: 200 });
  await assert.rejects(
    request("/api/x"),
    (error: unknown) =>
      error instanceof ApiError && error.code === "malformed" && error.message === "The response was empty."
  );

  globalThis.fetch = async () => new Response("null", { status: 200 });
  await assert.rejects(
    request("/api/x"),
    (error: unknown) =>
      error instanceof ApiError && error.code === "malformed" && error.message === "The response was empty."
  );
});

test("a transport failure is a network ApiError; a deadline is a timeout ApiError", async () => {
  setApiUrl("https://api.example.test");

  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(request("/api/x"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "network");
    assert.equal(isNetworkError(error), true);
    assert.equal(error.status, null);
    return true;
  });

  globalThis.fetch = (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  await assert.rejects(request("/api/slow", {}, { timeoutMs: 10 }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "timeout");
    assert.equal(isNetworkError(error), true);
    return true;
  });
});

test("an abort from the caller passes through unchanged, not as a timeout", async () => {
  setApiUrl("https://api.example.test");
  const controller = new AbortController();

  globalThis.fetch = (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    });

  const pending = request("/api/slow", { signal: controller.signal }, { timeoutMs: 5_000 });
  controller.abort();
  await assert.rejects(pending, (error: unknown) => {
    assert.equal(error instanceof ApiError, false);
    assert.ok(error instanceof DOMException);
    assert.equal(error.name, "AbortError");
    return true;
  });
});
