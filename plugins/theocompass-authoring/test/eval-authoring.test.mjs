import test from 'node:test';
import assert from 'node:assert/strict';
import { RULE_IDS, SEEDS, runDetection, runCorpusReplay } from '../scripts/eval-authoring.mjs';

test('every authoring rule id has a seeded bad fixture that the engine catches', () => {
  assert.equal(Object.keys(SEEDS).length, RULE_IDS.length);
  const { ok, rules } = runDetection();
  assert.deepEqual(rules.filter((r) => !r.caught), []);
  assert.equal(ok, true);
});

test('applied authoring corpus replays with zero error-level findings', () => {
  const corpus = runCorpusReplay();
  assert.equal(corpus.ok, true, JSON.stringify(corpus.errors.slice(0, 5)));
});
