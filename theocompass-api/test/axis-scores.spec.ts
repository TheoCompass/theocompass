/**
 * F6 regression: the Tolerance (13th) and Certainty (14th) axes are computed by
 * one shared module, `shared/rules/axis-scores.js`, for both the precompute
 * engine (3-decimal calibration CSV) and the Worker (1-decimal API payload).
 *
 * The expected values below are hand-computed from the documented formula, not
 * copied out of the implementation, so they pin the arithmetic rather than the
 * code's output.
 */
import { describe, expect, it } from "vitest";
import { computeCertaintyAxis, computeToleranceAxis } from "../src/axis-scores";
import {
  certaintyScore,
  toleranceScore,
} from "../../shared/rules/axis-scores.js";

type Sample = { certainty: number; weight: number; isSilence?: boolean };

const s = (certainty: number, weight: number, isSilence = false): Sample => ({
  certainty,
  weight,
  isSilence,
});

const api = (mean: number) => Number(mean.toFixed(1));

describe("shared certainty arithmetic", () => {
  it("maps a uniform 'Pretty Sure' (C=2) profile to 200/3, kept at 3 decimals", () => {
    const result = certaintyScore([s(2, 1), s(2, 1), s(2, 1), s(2, 1)]);
    expect(result.score).toBe(66.667);
    expect(result.mean).toBeCloseTo(66.6666667, 6);
    expect(result.count).toBe(4);
  });

  it("saturates at 100 when every answer is 'Certain' (C=3)", () => {
    expect(certaintyScore([s(3, 4), s(3, 1), s(3, 9)]).score).toBe(100);
  });

  it("floors at 0 when every answer is 'Not Sure' (C=0)", () => {
    expect(certaintyScore([s(0, 4), s(0, 2)]).score).toBe(0);
  });

  it("weights by priority: (C3, w4) (C1, w1) (C0, w3) (C2, w3) -> 1900/33", () => {
    const result = certaintyScore([s(3, 4), s(1, 1), s(0, 3), s(2, 3)]);
    expect(result.weightedSum).toBeCloseTo(19, 10);
    expect(result.totalWeight).toBeCloseTo(11, 10);
    expect(result.score).toBe(57.576);
    expect(result.count).toBe(4);
  });

  it("excludes silenced answers even with huge weights", () => {
    const affirmed = certaintyScore([s(3, 4), s(1, 1), s(0, 3), s(2, 3)]);
    const withSilence = certaintyScore([
      s(3, 4),
      s(1, 1),
      s(0, 3),
      s(2, 3),
      s(3, 100, true),
    ]);
    expect(withSilence.score).toBe(affirmed.score);
    expect(withSilence.count).toBe(affirmed.count);
  });

  it("ignores zero / non-finite weights instead of poisoning the average", () => {
    expect(certaintyScore([s(3, 0), s(1, 0)]).score).toBe(50);
    expect(certaintyScore([]).score).toBe(50);
    expect(certaintyScore([]).count).toBe(0);
    expect(certaintyScore([{ certainty: Number.NaN, weight: 1 }]).score).toBe(50);
  });
});

describe("shared tolerance arithmetic", () => {
  it("a neutral answer (T=2) lands on the midpoint", () => {
    const result = toleranceScore([{ certainty: 2, tolerance: 2 }]);
    expect(result.score).toBe(50);
    expect(result.weightedSum).toBeCloseTo(6, 10); // (1+2) * 1
    expect(result.totalWeight).toBeCloseTo(3, 10);
  });

  it("saturates at 100 at T=4 and floors at 0 at T=0", () => {
    expect(toleranceScore([{ certainty: 1, tolerance: 4 }]).score).toBe(100);
    expect(toleranceScore([{ certainty: 1, tolerance: 0 }]).score).toBe(0);
  });

  it("severity weighting: (T1,C2) weight 6 and (T3,C0) weight 2 -> 1.5 -> 37.5", () => {
    const result = toleranceScore([
      { certainty: 2, tolerance: 1 },
      { certainty: 0, tolerance: 3 },
    ]);
    // (1+2)*(1+|1-2|^1.5)=6 ; (1+0)*(1+|3-2|^1.5)=2 ; mean=12/8=1.5 ; *25
    expect(result.score).toBe(37.5);
    expect(result.totalWeight).toBeCloseTo(8, 10);
  });

  it("excludes silenced answers and falls back to 50 when none are affirmed", () => {
    expect(
      toleranceScore([
        { certainty: 3, tolerance: 4, isSilence: true },
        { certainty: 0, tolerance: 0, isSilence: true },
      ]).score
    ).toBe(50);
  });
});

describe("the Worker applies one rounding boundary over the shared mean", () => {
  const certaintyVectors: Sample[][] = [
    [s(2, 1), s(2, 1), s(2, 1), s(2, 1)],
    [s(3, 4), s(1, 1), s(0, 3), s(2, 3)],
    [s(0, 4), s(2, 1), s(3, 3), s(1, 3)],
    [s(3, 9), s(0, 1)],
    [],
  ];

  it.each(certaintyVectors.map((vector) => [vector]))(
    "certainty payload equals round(shared mean, 1) — %#",
    (vector) => {
      const shared = certaintyScore(vector);
      expect(computeCertaintyAxis(vector).score).toBe(api(shared.mean));
    }
  );

  const toleranceVectors = [
    [{ certainty: 2, tolerance: 2 }],
    [
      { certainty: 2, tolerance: 1 },
      { certainty: 0, tolerance: 3 },
    ],
    [{ certainty: 1, tolerance: 4 }],
    [{ certainty: 3, tolerance: 4, isSilence: true }],
  ];

  it.each(toleranceVectors.map((vector) => [vector]))(
    "tolerance payload equals round(shared mean, 1) — %#",
    (vector) => {
      const shared = toleranceScore(vector);
      expect(computeToleranceAxis(vector).score).toBe(api(shared.mean));
    }
  );

  it("keeps the documented one-decimal API values", () => {
    expect(computeCertaintyAxis([s(3, 4), s(1, 1), s(0, 3), s(2, 3)]).score).toBe(57.6);
    expect(computeCertaintyAxis([s(3, 4), s(1, 1), s(0, 3), s(2, 3)]).count).toBe(4);
  });
});
