import { test } from "node:test";
import assert from "node:assert/strict";
import { consentFromCookieHeader, CONSENT_COOKIE } from "./consent.ts";

test("no decision cookie yet reads as unset", () => {
  assert.equal(consentFromCookieHeader(""), "unset");
  assert.equal(consentFromCookieHeader("other=1; locale=en"), "unset");
});

test("Accept and Decline map to granted and denied", () => {
  assert.equal(consentFromCookieHeader(`${CONSENT_COOKIE}=true`), "granted");
  assert.equal(consentFromCookieHeader(`${CONSENT_COOKIE}=false`), "denied");
});

test("the decision is found among other cookies", () => {
  const header = `locale=de; ${CONSENT_COOKIE}=true; theme=dark`;
  assert.equal(consentFromCookieHeader(header), "granted");
});

test("lookalike cookie names do not count as consent", () => {
  assert.equal(consentFromCookieHeader("x-theocompass-consent=true"), "unset");
  assert.equal(consentFromCookieHeader(`${CONSENT_COOKIE}-old=true`), "unset");
});

test("unknown or malformed values never grant consent", () => {
  assert.equal(consentFromCookieHeader(`${CONSENT_COOKIE}=yes`), "unset");
  assert.equal(consentFromCookieHeader(`${CONSENT_COOKIE}=`), "unset");
  assert.equal(consentFromCookieHeader(`${CONSENT_COOKIE}=%E0%A4%A`), "unset");
});
