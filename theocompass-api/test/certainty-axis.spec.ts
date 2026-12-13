import { describe, it, expect } from 'vitest';
import {
  computeCertaintyAxis,
  CERTAINTY_FALLBACK,
  type WeightedCertaintySample,
} from '../src/axis-scores';

/**
 * Golden fixtures for the 14th axis (Certainty).
 *
 * The axis mirrors the 13th (Tolerance) exactly, adjusted to the 0-3 scale:
 *   - score = round1( (sum of C*w / sum of w) * 100/3 )
 *   - affirmed-only (silence contributes no epistemic claim)
 *   - w = (1 + T) * (1 + |C - 1.5|^1.5)   -- the answer's own sliders, NOT the
 *     question's priority (ruled: the 14th axis is not priority-weighted)
 *
 * Every expected number below is derived by hand and shown in the comment.
 */

const s = (certainty: number, tolerance: number, isSilence = false): WeightedCertaintySample => ({
  certainty,
  tolerance,
  isSilence,
});

const SEV15 = Math.pow(1.5, 1.5); // 1.8371173

describe('computeCertaintyAxis - golden fixtures', () => {
  it('uniform "Pretty Sure" (C=2) maps to two thirds of the scale', () => {
    // mean = 2 exactly -> 2 * 100/3 = 66.666... -> 66.7
    const result = computeCertaintyAxis([s(2, 2), s(2, 2), s(2, 2), s(2, 2)]);
    expect(result.score).toBe(66.7);
    expect(result.count).toBe(4);
  });

  it('all "Certain" (C=3) saturates at 100 regardless of the other slider', () => {
    // mean = 3 -> 3 * 100/3 = 100
    expect(computeCertaintyAxis([s(3, 0), s(3, 2), s(3, 4)]).score).toBe(100);
  });

  it('all "Not Sure" (C=0) floors at 0', () => {
    // mean = 0 -> 0
    expect(computeCertaintyAxis([s(0, 2), s(0, 4)]).score).toBe(0);
  });

  it('mirrors tolerance: (C3,T2) and (C1,T0) produce the documented value', () => {
    // weight(C3,T2) = 3 * (1 + |3-1.5|^1.5) = 3 * (1 + SEV15) = 8.511352
    // weight(C1,T0) = 1 * (1 + |1-1.5|^1.5) = 1.353553
    // mean = (3*8.511352 + 1*1.353553) / 9.864905 = 2.72558
    // score = 2.72558 * 100/3 = 90.8527... -> 90.9
    const result = computeCertaintyAxis([s(3, 2), s(1, 0)]);
    expect(result.score).toBe(90.9);
    expect(result.weightedSum).toBeCloseTo(3 * (3 * (1 + SEV15)) + 1.3535533905932737, 9);
    expect(result.totalWeight).toBeCloseTo(3 * (1 + SEV15) + 1.3535533905932737, 9);
    expect(result.count).toBe(2);
  });

  it('is symmetric for a C=0 / C=3 pair around the 1.5 midpoint', () => {
    // equal severities and tolerances -> mean 1.5 -> 50, and its flip is 50
    expect(computeCertaintyAxis([s(0, 2), s(3, 2)]).score).toBe(50);
  });

  it('falls back to the neutral midpoint when nothing is affirmed', () => {
    expect(computeCertaintyAxis([]).score).toBe(CERTAINTY_FALLBACK);
    expect(CERTAINTY_FALLBACK).toBe(50);
    // Silence-only input, including extremes that must NOT leak in.
    expect(
      computeCertaintyAxis([s(3, 4, true), s(0, 0, true)]).score
    ).toBe(50);
  });
});

describe('computeCertaintyAxis - invariants', () => {
  it('excludes silenced answers entirely (affirmed-only)', () => {
    const affirmedOnly = computeCertaintyAxis([s(3, 2), s(1, 0)]);
    const withSilence = computeCertaintyAxis([
      s(3, 2),
      s(1, 0),
      s(3, 4, true), // "hostile" certainty must not move the axis
    ]);
    expect(withSilence.score).toBe(affirmedOnly.score);
    expect(withSilence.count).toBe(affirmedOnly.count);
  });

  it('does not read a priority weight: a legacy weight field is ignored', () => {
    // The ruling: the 14th axis is NOT weighted by question priority. A stray
    // `weight` on the sample must not change the C/T mirror.
    const samples = [
      { certainty: 3, tolerance: 2, weight: 1 },
      { certainty: 0, tolerance: 2, weight: 100 },
    ] as unknown as WeightedCertaintySample[];
    expect(computeCertaintyAxis(samples).score).toBe(50);
  });

  it('ignores non-finite sliders instead of poisoning the average', () => {
    expect(computeCertaintyAxis([s(Number.NaN, 2), s(3, 2)]).score).toBe(100);
    expect(computeCertaintyAxis([s(3, Number.NaN)]).score).toBe(50);
    expect(computeCertaintyAxis([s(3, Number.NaN)]).count).toBe(0);
  });

  it('is monotonically non-decreasing in certainty', () => {
    let previous = -1;
    for (let c = 0; c <= 3; c += 1) {
      const score = computeCertaintyAxis([s(c, 2)]).score;
      expect(score).toBeGreaterThanOrEqual(previous);
      previous = score;
    }
  });

  it('stays inside 0-100 for any legal 0-3 / 0-4 input', () => {
    for (let c = 0; c <= 3; c += 1) {
      for (let t = 0; t <= 4; t += 1) {
        const score = computeCertaintyAxis([s(c, t), s(c, t)]).score;
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }
    }
  });
});
