import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectReviewMetrics, collectSessionMetrics } from '../scripts/authoring-metrics.mjs';

test('review metrics classify cards by the exception-based rule', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tc-metrics-'));
  try {
    writeFileSync(
      join(dir, 'q.json'),
      JSON.stringify({
        phase: 'question-content',
        items: [
          { key: 'a', target: 'option:Q_A01:answer_text', kind: 'change', before: 'x', value: 'y', score: 6, decision: 'implement', auto: true },
          { key: 'b', target: 'option:Q_A02:theological_label', kind: 'change', before: 'x', value: 'y', score: 9, decision: 'pending' },
          { key: 'c', target: 'option:Q_A03:description', kind: 'change', before: 'x', value: 'Transubstantiation is the change.', score: 2, decision: 'implement' },
          { key: 'd', target: 'option:Q_A04:theological_label', kind: 'keep', value: 'old', decision: 'implement' },
        ],
      }),
    );
    const out = collectReviewMetrics({ reviews: dir });
    assert.equal(out.ok, true);
    assert.equal(out.reviews, 1);
    assert.equal(out.items, 4);
    assert.equal(out.cards, 2); // score 9 + rule error on the description
    assert.deepEqual(out.cardsByReason, { judgment: 1, ruleError: 1 });
    assert.equal(out.listed, 2);
    assert.equal(out.legacyUnscored, 1);
    assert.deepEqual(out.decisions, { implement: 3, notImplement: 0, pending: 1 });
    assert.equal(out.autoApproved, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing stores are reported, not thrown', () => {
  const out = collectReviewMetrics({ reviews: join(tmpdir(), 'tc-metrics-missing-dir') });
  assert.equal(out.ok, false);
  assert.match(out.error, /review store not found/);
  const sessions = collectSessionMetrics({ sessions: join(tmpdir(), 'tc-metrics-missing-sessions') });
  assert.equal(sessions.ok, false);
  assert.match(sessions.error, /session log directory not found/);
});
