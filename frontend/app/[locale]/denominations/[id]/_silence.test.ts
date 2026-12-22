import { test } from "node:test";
import assert from "node:assert/strict";
import { SILENCE_STANCE_COPY, silenceToneOf } from "./_silence.ts";

test("the two silences read differently and are distinct from a blank answer", () => {
  assert.equal(silenceToneOf({ silence_type: "apathetic" }), "apathetic");
  assert.equal(silenceToneOf({ silence_type: "hostile" }), "hostile");
  assert.equal(silenceToneOf({ silence_type: null }), null);
  assert.equal(silenceToneOf({}), null);
  assert.equal(silenceToneOf({ silence_type: "something else" }), null);
  assert.equal(SILENCE_STANCE_COPY.apathetic.headline, "The question doesn’t apply");
  assert.equal(SILENCE_STANCE_COPY.hostile.headline, "The question is rejected");
  assert.notEqual(
    SILENCE_STANCE_COPY.apathetic.headline,
    SILENCE_STANCE_COPY.hostile.headline,
  );
});
