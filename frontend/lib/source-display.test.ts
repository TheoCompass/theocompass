import { test } from "node:test";
import assert from "node:assert/strict";
import { isInferredSource, sourceDisplay } from "./source-display.ts";

test("inferred source: description is the single rationale, citation_text is the fallback", () => {
  const inferred = {
    citation_text: "Legacy rationale from generation.",
    description: "Reviewed 15 to 25 word rationale.",
    is_inferred: true,
  };
  assert.deepEqual(sourceDisplay(inferred), {
    primary: "Reviewed 15 to 25 word rationale.",
    secondary: null,
    inferred: true,
  });
  assert.deepEqual(sourceDisplay({ ...inferred, description: "" }), {
    primary: "Legacy rationale from generation.",
    secondary: null,
    inferred: true,
  });
  assert.deepEqual(sourceDisplay({ ...inferred, description: "   " }), {
    primary: "Legacy rationale from generation.",
    secondary: null,
    inferred: true,
  });
});

test("admin integer flag 1 counts as inferred; null/0/undefined do not", () => {
  assert.equal(isInferredSource({ citation_text: "x", is_inferred: 1 }), true);
  assert.equal(isInferredSource({ citation_text: "x", is_inferred: true }), true);
  assert.equal(isInferredSource({ citation_text: "x", is_inferred: 0 }), false);
  assert.equal(isInferredSource({ citation_text: "x", is_inferred: null }), false);
  assert.equal(isInferredSource({ citation_text: "x" }), false);
});

test("written source keeps its citation and shows the description as a note", () => {
  assert.deepEqual(
    sourceDisplay({
      citation_text: "Irenaeus, Against Heresies III.3.4",
      description: "Reports the succession of Roman bishops from the apostles.",
      is_inferred: false,
    }),
    {
      primary: "Irenaeus, Against Heresies III.3.4",
      secondary: "Reports the succession of Roman bishops from the apostles.",
      inferred: false,
    },
  );
  assert.deepEqual(
    sourceDisplay({ citation_text: "  Irenaeus, Against Heresies III.3.4  ", description: null }),
    {
      primary: "Irenaeus, Against Heresies III.3.4",
      secondary: null,
      inferred: false,
    },
  );
});
