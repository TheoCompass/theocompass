import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCORE_CALIBRATION_EXPONENT,
  calibrateMatchPercentage,
} from './match-calibration.js';

test('calibration exponent is pinned to the audited 2.1 curve', () => {
  assert.equal(SCORE_CALIBRATION_EXPONENT, 2.1);
});

test('calibration preserves boundary values and clamps out-of-range inputs', () => {
  assert.equal(calibrateMatchPercentage(0), 0);
  assert.equal(calibrateMatchPercentage(100), 100);
  assert.equal(calibrateMatchPercentage(-10), 0);
  assert.equal(calibrateMatchPercentage(110), 100);
  assert.ok(Math.abs(calibrateMatchPercentage(72.1) - 50.3) < 0.05);
});

test('calibration is strictly increasing for interior scores', () => {
  let previous = calibrateMatchPercentage(0);
  for (let raw = 0.5; raw <= 100; raw += 0.5) {
    const current = calibrateMatchPercentage(raw);
    assert.ok(current > previous, `expected ${raw} to map above ${raw - 0.5}`);
    previous = current;
  }
});

test('calibration preserves all 230 rank orders (Spearman rho = 1)', () => {
  const raw = Array.from({ length: 230 }, (_, index) => 5 + index * 0.4);
  const calibrated = raw.map(calibrateMatchPercentage);
  const rank = (values) => {
    const order = [...values.keys()].sort((a, b) => values[b] - values[a]);
    const ranks = new Array(values.length);
    order.forEach((valueIndex, position) => { ranks[valueIndex] = position + 1; });
    return ranks;
  };
  const rawRanks = rank(raw);
  const calibratedRanks = rank(calibrated);
  assert.deepEqual(calibratedRanks, rawRanks);
  const n = raw.length;
  const dSquared = rawRanks.reduce((sum, r, index) => sum + (r - calibratedRanks[index]) ** 2, 0);
  const rho = 1 - (6 * dSquared) / (n * (n * n - 1));
  assert.equal(rho, 1);
});
