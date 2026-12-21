/**
 * Regression: D1 stores an N/A axis as NULL (INVARIANTS.md). The admin
 * question save validates the stored scoring rows, so a NULL cell (e.g. the
 * seven CHR_19 Super_Nat cells) must count as the explicit N/A marker, not as
 * an empty cell — otherwise no question with an N/A axis can be saved.
 */
import { describe, expect, it } from "vitest";
import {
  filledAxisCount,
  validateQuestion,
} from "../../shared/rules/questions.js";

const AXES = [
  "Theol_Cons_Lib", "Social_Cons_Lib", "Counter_Pro_Modern", "Super_Nat",
  "Cult_Sep_Eng", "Cleric_Egal", "Div_Hum_Agency", "Commun_Indiv",
  "Liturg_Spont", "Sacram_Funct", "Literal_Crit", "Intellect_Exper",
];

const vector = (overrides: Record<string, number | null | undefined> = {}) =>
  Object.fromEntries(AXES.map((axis) => [axis, axis in overrides ? overrides[axis] : 0]));

const option = (id: string, scoring: Record<string, unknown>) => ({
  id,
  answer_text: `answer ${id}`,
  theological_label: `label ${id}`,
  scoring,
});

const record = (options: unknown[]) => ({
  full_text: "Question?",
  category_code: "CHR",
  priority_score: 10,
  include_quick: 1,
  include_standard: 1,
  include_deep: 1,
  options,
});

describe("validateQuestion treats a stored NULL axis as N/A", () => {
  const context = { categories: ["CHR"] };

  it("accepts a NULL Super_Nat cell (D1 N/A) and counts it as filled", () => {
    const scoring = vector({ Super_Nat: null });
    expect(filledAxisCount(scoring)).toBe(12);
    const result = validateQuestion(
      record([option("Q_A01", { ...scoring }), option("Q_A02", { ...scoring })]),
      context,
    );
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("still rejects an absent axis key and an explicit empty string", () => {
    const missing = vector({ Super_Nat: undefined });
    delete (missing as Record<string, unknown>).Super_Nat;
    expect(filledAxisCount(missing)).toBe(11);
    const absorbed = validateQuestion(
      record([option("Q_A01", missing), option("Q_A02", vector())]),
      context,
    );
    expect(absorbed.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ column: "Super_Nat", rule: "axis_numeric" }),
      ]),
    );

    const blank = validateQuestion(
      record([option("Q_A01", vector({ Super_Nat: "" })), option("Q_A02", vector())]),
      context,
    );
    expect(blank.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ column: "Super_Nat", rule: "axis_numeric" }),
      ]),
    );
  });
});
