import { test } from "node:test";
import assert from "node:assert/strict";
import type { QuizStats } from "./api-stats.ts";
import {
  BREAKDOWN_RUNS,
  collectiveFigures,
  hasCurrentCloseness,
  hasCurrentFamilyShares,
} from "./quiz-stats.ts";

function stats(overrides: Partial<QuizStats> = {}): QuizStats {
  return {
    totalQuizzes: 100,
    today: 1,
    last7Days: 5,
    trackingSince: "2026-01-01",
    byMode: { quick: 100, standard: 0, deep: 0 },
    topFamilies: [],
    topMatches: [],
    avgTopMatch: 70,
    medianTopMatch: 72.5,
    scoreHistogram: new Array(20).fill(0),
    scoreSample: 100,
    familySample: 100,
    matchSample: 100,
    distinctFamilies: 1,
    posture: { tolerance: null, certainty: null, sample: 0 },
    feedback: {
      total: 0,
      averageRating: null,
      accurateYes: 0,
      accurateNo: 0,
      ratingHistogram: [0, 0, 0, 0, 0],
    },
    ...overrides,
  };
}

test("current-data sample helpers require the full breakdown sample", () => {
  assert.equal(hasCurrentCloseness(stats({ scoreSample: BREAKDOWN_RUNS - 1 })), false);
  assert.equal(hasCurrentCloseness(stats({ scoreSample: BREAKDOWN_RUNS })), true);
  assert.equal(hasCurrentFamilyShares(stats({ familySample: BREAKDOWN_RUNS - 1 })), false);
  assert.equal(hasCurrentFamilyShares(stats({ familySample: BREAKDOWN_RUNS })), true);
});

test("the hero median is hidden until closeness has enough current-data runs", () => {
  const sparse = collectiveFigures(stats({ scoreSample: BREAKDOWN_RUNS - 1 }));
  assert.deepEqual(
    sparse.map((figure) => figure.key),
    ["runs"]
  );

  const ready = collectiveFigures(stats({ scoreSample: BREAKDOWN_RUNS }));
  assert.deepEqual(
    ready.map((figure) => figure.key),
    ["runs", "closeness"]
  );
  assert.equal(ready[1].value, "72.5%");
  assert.equal(ready[1].note, `over ${BREAKDOWN_RUNS} scored runs`);
});

test("feedback keeps its lifetime history while current-data closeness waits", () => {
  const figures = collectiveFigures(
    stats({
      scoreSample: 0,
      feedback: {
        total: 12,
        averageRating: 4.5,
        accurateYes: 8,
        accurateNo: 2,
        ratingHistogram: [0, 0, 0, 6, 6],
      },
    })
  );
  assert.deepEqual(
    figures.map((figure) => figure.key),
    ["runs", "rating"]
  );
  assert.equal(figures[1].value, "4.5 / 5");
});
