import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeMessages, type MessageTree } from "./mergeMessages.ts";

test("an override wins over the English fallback", () => {
  const merged = mergeMessages({ title: "Hello" }, { title: "Hallo" });
  assert.deepEqual(merged, { title: "Hallo" });
});

test("nested branches are merged key by key", () => {
  const fallback: MessageTree = {
    quiz: { start: "Start", next: "Next", deep: { a: "A" } },
    footer: "Footer",
  };
  const merged = mergeMessages(fallback, {
    quiz: { next: "Weiter", deep: { a: "Ah" } },
  });
  assert.deepEqual(merged, {
    quiz: { start: "Start", next: "Weiter", deep: { a: "Ah" } },
    footer: "Footer",
  });
});

test("empty or whitespace-only translations keep the fallback", () => {
  const merged = mergeMessages(
    { a: "A", b: "B", c: "C" },
    { a: "", b: "   ", c: "\n\t" },
  );
  assert.deepEqual(merged, { a: "A", b: "B", c: "C" });
});

test("a missing translation does not remove the fallback key", () => {
  const merged = mergeMessages({ a: "A", b: "B" }, { a: "Ä" });
  assert.equal(merged.b, "B");
});

test("a branch override never replaces a fallback string", () => {
  const merged = mergeMessages({ a: "A" }, { a: { nested: "x" } });
  assert.equal(merged.a, "A");
});

test("a non-empty string override replaces the fallback value", () => {
  const merged = mergeMessages({ a: { nested: "x" }, b: "B" }, { a: "A", b: "B!" });
  assert.equal(merged.a, "A");
  assert.equal(merged.b, "B!");
});

test("neither input is mutated", () => {
  const fallback: MessageTree = { quiz: { start: "Start" } };
  const overrides: MessageTree = { quiz: { start: "Début" } };
  const merged = mergeMessages(fallback, overrides);
  assert.deepEqual(fallback, { quiz: { start: "Start" } });
  assert.deepEqual(overrides, { quiz: { start: "Début" } });
  assert.notEqual(merged.quiz, overrides.quiz);
});
