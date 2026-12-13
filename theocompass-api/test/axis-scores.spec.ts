/**
 * F6 regression: the Tolerance (13th) and Certainty (14th) axes are computed by
 * one shared module, `shared/rules/axis-scores.js`, for both the precompute
 * engine (3-decimal calibration CSV) and the Worker (1-decimal API payload).
 *
 * Both axes derive their own weights from (C, T), mirroring each other:
 *   - Tolerance: w = (1 + C) * (1 + |T - 2|^1.5)
 *   - Certainty: w = (1 + T) * (1 + |C - 1.5|^1.5)   (0-3 scale, midpoint 1.5)
 *
 * The expected values below are hand-computed from that formula, not copied out
 * of the implementation, so they pin the arithmetic rather than the code output.
 */
import { describe, expect, it } from "vitest";
import {
  computeCertaintyAxis,
  computeToleranceAxis,
  toleranceImportance,
} from "../src/axis-scores";
import {
  certaintyScore,
  toleranceScore,
} from "../../shared/rules/axis-scores.js";

type Sample = { certainty: number; tolerance: number; isSilence?: boolean };

const s = (certainty: number, tolerance: number, isSilence = false): Sample => ({
  certainty,
  tolerance,
  isSilence,
});

const api = (mean: number) => Number(mean.toFixed(1));
const SEV15 = Math.pow(1.5, 1.5); // 1.8371173...

describe("shared certainty arithmetic", () => {
  it("maps a uniform 'Pretty Sure' (C=2) profile to 200/3, kept at 3 decimals", () => {
    const result = certaintyScore([s(2, 2), s(2, 2), s(2, 2), s(2, 2)]);
    expect(result.score).toBe(66.667);
    expect(result.mean).toBeCloseTo(66.6666667, 6);
    expect(result.count).toBe(4);
  });

  it("saturates at 100 when every answer is 'Certain' (C=3)", () => {
    expect(certaintyScore([s(3, 2), s(3, 0), s(3, 4)]).score).toBe(100);
  });

  it("floors at 0 when every answer is 'Not Sure' (C=0)", () => {
    expect(certaintyScore([s(0, 2), s(0, 4)]).score).toBe(0);
  });

  it("mirrors tolerance: (C3,T2) and (C1,T0) -> 90.853", () => {
    // severity: |3-1.5|^1.5 = 1.8371173 ; |1-1.5|^1.5 = 0.3535534
    // weights: (1+2)*(1+1.8371) = 8.5113519 ; (1+0)*(1+0.3535534) = 1.3535534
    // mean = (3*8.5113519 + 1*1.3535534) / (8.5113519 + 1.3535534) = 2.72558
    // score = 2.72558 * 100/3 = 90.8527... -> 90.853
    const result = certaintyScore([s(3, 2), s(1, 0)]);
    expect(result.weightedSum).toBeCloseTo(3 * 3 * (1 + SEV15) + (1 + 0.3535533905932737), 10);
    expect(result.totalWeight).toBeCloseTo(3 * (1 + SEV15) + (1 + 0.3535533905932737), 10);
    expect(result.score).toBe(90.853);
    expect(result.mean).toBeCloseTo(90.852736, 5);
  });

  it("tolerance amplifies an answer's importance across differing C", () => {
    // (C3,T4) weight (1+4)*(1+1.8371)=14.185587 ; (C1,T0) weight 1.353553
    // mean = (3*14.185587 + 1*1.353553) / 15.53914 = 2.825789 -> 94.193
    expect(certaintyScore([s(3, 4), s(1, 0)]).score).toBe(94.193);
  });

  it("is symmetric for a C=0 / C=3 pair (both severities equal) -> 50", () => {
    expect(certaintyScore([s(0, 2), s(3, 2)]).score).toBe(50);
  });

  it("no longer reads a priority weight: a legacy weight field is ignored", () => {
    // The ruling was that the 14th axis is not priority-weighted; an injected
    // `weight` must not move the score off the C/T mirror.
    const withLegacyWeights = [
      { certainty: 3, tolerance: 2, weight: 1 },
      { certainty: 0, tolerance: 2, weight: 100 },
    ];
    expect(certaintyScore(withLegacyWeights as Sample[]).score).toBe(50);
  });

  it("excludes silenced answers even with hostile sliders", () => {
    const affirmed = certaintyScore([s(3, 2), s(1, 0)]);
    const withSilence = certaintyScore([s(3, 2), s(1, 0), s(3, 4, true)]);
    expect(withSilence.score).toBe(affirmed.score);
    expect(withSilence.count).toBe(affirmed.count);
  });

  it("ignores non-finite sliders instead of poisoning the average", () => {
    expect(certaintyScore([]).score).toBe(50);
    expect(certaintyScore([]).count).toBe(0);
    expect(certaintyScore([s(Number.NaN, 2), s(3, 2)]).score).toBe(100);
    expect(certaintyScore([s(3, Number.NaN)]).score).toBe(50);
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
    [s(2, 2), s(2, 2), s(2, 2), s(2, 2)],
    [s(3, 2), s(1, 0)],
    [s(0, 4), s(2, 2), s(3, 4), s(1, 0)],
    [s(3, 4), s(0, 4)],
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
    expect(computeCertaintyAxis([s(3, 2), s(1, 0)]).score).toBe(90.9);
    expect(computeCertaintyAxis([s(3, 2), s(1, 0)]).count).toBe(2);
    expect(computeCertaintyAxis([s(2, 2), s(2, 2)]).score).toBe(66.7);
  });
});

describe("tolerance importance curve (F17)", () => {
  it("matches the methodology's 0.625 slope table", () => {
    // T_amp_side(T) = 0.5 + (4 - T) * (2.5 / 4)
    expect(toleranceImportance(0)).toBe(3.0);
    expect(toleranceImportance(1)).toBeCloseTo(2.375, 10);
    expect(toleranceImportance(2)).toBe(1.75);
    expect(toleranceImportance(3)).toBeCloseTo(1.125, 10);
    expect(toleranceImportance(4)).toBe(0.5);
  });

  it("falls back to the neutral weight when the slider is missing", () => {
    expect(toleranceImportance(undefined)).toBe(1.75);
    expect(toleranceImportance(Number.NaN)).toBe(1.75);
  });
});
