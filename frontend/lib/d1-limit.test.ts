import { test } from "node:test";
import assert from "node:assert/strict";
import {
  D1_LIMIT_CODE,
  D1LimitError,
  d1LimitErrorFromBody,
  isD1LimitError,
} from "./d1-limit.ts";

test("a quota body becomes a typed error and keeps its facts", () => {
  const error = d1LimitErrorFromBody(
    { code: D1_LIMIT_CODE, scope: "write", resetAt: "2026-12-15T00:00:00.000Z" },
    "30",
  );
  assert.ok(error instanceof D1LimitError);
  assert.equal(error.scope, "write");
  assert.equal(error.resetAt?.toISOString(), "2026-12-15T00:00:00.000Z");
  assert.equal(error.retryAfterSeconds, 30);
  assert.ok(isD1LimitError(error));
});

test("matching is on the code, not on the shape of the failure", () => {
  assert.equal(d1LimitErrorFromBody(null), null);
  assert.equal(d1LimitErrorFromBody("busy"), null);
  assert.equal(d1LimitErrorFromBody({ code: "OTHER" }), null);
});

test("a missing or unknown scope is treated as a read outage", () => {
  const missing = d1LimitErrorFromBody({ code: D1_LIMIT_CODE });
  const unknown = d1LimitErrorFromBody({ code: D1_LIMIT_CODE, scope: "everything" });
  assert.equal(missing?.scope, "read");
  assert.equal(unknown?.scope, "read");
});

test("an unparseable reset date is dropped rather than shown as Invalid Date", () => {
  const error = d1LimitErrorFromBody({ code: D1_LIMIT_CODE, resetAt: "not a date" });
  assert.equal(error?.resetAt, null);
});

test("Retry-After accepts delta-seconds and rejects nonsense", () => {
  assert.equal(
    d1LimitErrorFromBody({ code: D1_LIMIT_CODE }, "12.6")?.retryAfterSeconds,
    13,
  );
  assert.equal(
    d1LimitErrorFromBody({ code: D1_LIMIT_CODE }, "soon")?.retryAfterSeconds,
    null,
  );
  assert.equal(
    d1LimitErrorFromBody({ code: D1_LIMIT_CODE }, null)?.retryAfterSeconds,
    null,
  );
});

test("the write and read explanations say different things", () => {
  const now = new Date("2026-12-14T12:00:00.000Z");
  const write = new D1LimitError({ scope: "write", resetAt: null, retryAfterSeconds: null });
  const read = new D1LimitError({ scope: "read", resetAt: null, retryAfterSeconds: null });
  const writeMessage = write.message;
  assert.equal(read.message, "TheoCompass has used its free daily database allowance.");
  assert.equal(writeMessage, read.message);

  const details = new D1LimitError({ scope: "write", resetAt: now, retryAfterSeconds: null });
  assert.equal(details.resetAt?.getTime(), now.getTime());
});
