import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DENOMINATION_SCOPES,
  PHASES,
  applyDecisions,
  approvedUnapplied,
  commentedCount,
  normalizeItems,
  normalizeSources,
  parseTaskKey,
  RATIONALE_MAX_WORDS,
  rationaleWords,
  scoreBuckets,
  summarize,
  taskKeyOf,
} from '../lib/checklist.js';

test('phases cover the three ordered stages', () => {
  assert.deepEqual(Object.keys(PHASES), ['question-content', 'question-hidden', 'denomination-data']);
  assert.deepEqual(Object.values(PHASES).map((p) => p.order), [1, 2, 3]);
});

test('task key round-trips and rejects unknown phases', () => {
  const key = taskKeyOf('question-hidden', 'GOD_01');
  assert.equal(key, 'question-hidden:GOD_01');
  assert.deepEqual(parseTaskKey(key), { ok: true, phase: 'question-hidden', id: 'GOD_01', entity: 'question' });
  assert.equal(parseTaskKey('nope:GOD_01').ok, false);
  assert.equal(parseTaskKey('question-content:').ok, false);
  assert.equal(parseTaskKey('denomination-data:DENOM_001').entity, 'denomination');
});

test('normalizeItems requires rationale, unique keys and a value', () => {
  const base = { key: 'a', target: 'hidden:Theol_Cons_Lib', label: 'Theology', value: 20, rationale: 'because', score: 5, sources: ['Some work https://example.org'] };
  const ok = normalizeItems([base]);
  assert.equal(ok.ok, true);
  assert.equal(ok.items[0].decision, 'pending');
  assert.match(ok.items[0].sources[0].title, /https:\/\/example\.org/);

  const missing = normalizeItems([{ ...base, rationale: '  ', score: 5 }]);
  assert.equal(missing.ok, false);
  assert.match(missing.errors[0], /rationale/);

  const dup = normalizeItems([base, { ...base, value: 30 }]);
  assert.equal(dup.ok, false);
  assert.match(dup.errors[0], /duplicate key/);

  const noValue = normalizeItems([{ key: 'a', target: 't', label: 'l', rationale: 'r', score: 5 }]);
  assert.equal(noValue.ok, false);
  assert.match(noValue.errors[0], /value/);

  const empty = normalizeItems([]);
  assert.equal(empty.ok, false);
});

test('rationale is capped at 50 words', () => {
  assert.equal(RATIONALE_MAX_WORDS, 50);
  const base = { key: 'a', target: 'hidden:Theol_Cons_Lib', label: 'Theology', value: 20, score: 5 };
  const words = (n) => Array.from({ length: n }, (_, i) => `w${i + 1}`).join(' ');
  assert.equal(rationaleWords('  one  two\nthree '), 3);
  const ok = normalizeItems([{ ...base, rationale: words(50) }]);
  assert.equal(ok.ok, true);
  const tooLong = normalizeItems([{ ...base, rationale: words(51) }]);
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.errors[0], /51 words; keep it to 50 words or fewer/);
});

test('every item must carry an integer review-attention score from 0 to 10', () => {
  const base = { key: 'a', target: 'hidden:Theol_Cons_Lib', label: 'Theology', value: 20, rationale: 'because', score: 9 };
  const ok = normalizeItems([base]);
  assert.equal(ok.ok, true);
  assert.equal(ok.items[0].score, 9);
  for (const bad of [undefined, null, -1, 11, 5.5, '7']) {
    const res = normalizeItems([{ ...base, score: bad }]);
    assert.equal(res.ok, false, `score ${String(bad)} should be rejected`);
    assert.match(res.errors[0], /score/);
  }
  assert.deepEqual(scoreBuckets([{ score: 0 }, { score: 3 }, { score: 4 }, { score: 6 }, { score: 7 }, { score: 10 }, {}]), {
    low: 2,
    medium: 2,
    high: 2,
    unscored: 1,
  });
});

test('normalizeSources accepts strings and {title,url} and rejects non-http urls', () => {
  assert.deepEqual(normalizeSources(['Book']), [{ title: 'Book' }]);
  assert.deepEqual(normalizeSources([{ title: 'Site', url: 'https://example.org/a' }]), [
    { title: 'Site', url: 'https://example.org/a', strength: 'secondary' },
  ]);
  assert.deepEqual(normalizeSources([{ title: 'Official', url: 'https://example.org/a', strength: 'primary' }]), [
    { title: 'Official', url: 'https://example.org/a', strength: 'primary' },
  ]);
  assert.deepEqual(normalizeSources([{ title: 'Contested', url: 'https://example.org/b', strength: 'contested' }]), [
    { title: 'Contested', url: 'https://example.org/b', strength: 'contested' },
  ]);
  assert.equal(normalizeSources([{ title: 'Bad', url: 'https://example.org/a', strength: 'inferred' }]), null);
  assert.equal(normalizeSources([{ title: 'Bad', url: 'https://example.org/a', strength: 'unknown' }]), null);
  assert.deepEqual(normalizeSources([{ title: 'Inferred basis', inferred: true }]), [
    { title: 'Inferred basis', inferred: true },
  ]);
  assert.equal(normalizeSources([{ title: 'Bad', inferred: true, strength: 'primary' }]), null);
  assert.equal(normalizeSources([{ title: 'x', url: 'javascript:alert(1)' }]), null);
  assert.equal(normalizeSources([42]), null);
});

test('applyDecisions stores implement / not_implement and resets appliedAt', () => {
  const { items } = normalizeItems([
    { key: 'a', target: 't', label: 'A', value: 1, rationale: 'r', score: 5 },
    { key: 'b', target: 't2', label: 'B', value: 2, rationale: 'r', score: 5 },
  ]);
  items[0].appliedAt = '2026-01-01T00:00:00.000Z';
  items[0].decision = 'implement';
  const result = applyDecisions(items, { a: 'not_implement', b: 'implement' });
  assert.equal(result.ok, true);
  assert.equal(result.items[0].decision, 'not_implement');
  assert.equal(result.items[0].appliedAt, null);
  assert.equal(result.items[1].decision, 'implement');
  assert.deepEqual(summarize(result.items), { pending: 0, implement: 1, not_implement: 1, applied: 0, keep: 0, change: 2 });
  assert.deepEqual(approvedUnapplied(result.items).map((i) => i.key), ['b']);

  const bad = applyDecisions(items, { zzz: 'implement' });
  assert.equal(bad.ok, false);
  const badValue = applyDecisions(items, { a: 'maybe' });
  assert.equal(badValue.ok, false);
  // Unmentioned keys keep their decision.
  const partial = applyDecisions(items, { b: 'implement' });
  assert.equal(partial.items[0].decision, 'implement');
});

test('keep items are derived from value == before or declared with kind "keep"', () => {
  const changed = { key: 'c', target: 'question:text', label: 'Wording', before: 'Old', value: 'New', rationale: 'clearer', score: 5 };
  const same = { key: 'k', target: 'option:A:answer_text', label: 'Answer', before: 'Same', value: 'Same', rationale: 'fits', score: 5 };
  const out = normalizeItems([changed, same]);
  assert.equal(out.ok, true);
  assert.equal(out.items[0].kind, 'change');
  assert.equal(out.items[1].kind, 'keep');
  assert.equal(out.items[1].sources.length, 0);

  const explicit = normalizeItems([{ ...changed, kind: 'keep' }]);
  assert.equal(explicit.ok, false);
  assert.match(explicit.errors[0], /keep.*value must equal before/);

  const badKind = normalizeItems([{ ...changed, kind: 'maybe' }]);
  assert.equal(badKind.ok, false);
  assert.match(badKind.errors[0], /kind must be/);

  const keepNoBefore = normalizeItems([{ key: 'x', target: 't', label: 'L', value: 'v', rationale: 'r', score: 5, kind: 'keep', before: 'v' }]);
  assert.equal(keepNoBefore.ok, true);
  assert.equal(keepNoBefore.items[0].kind, 'keep');
});

test('checklists have no item cap', () => {
  const items = Array.from({ length: 300 }, (_, i) => ({
    key: `k${i}`,
    target: `answer:Q${i}:answer_text`,
    label: `L${i}`,
    before: 'old',
    value: 'new',
    rationale: 'r', score: 5,
  }));
  const out = normalizeItems(items);
  assert.equal(out.ok, true);
  assert.equal(out.items.length, 300);
  assert.equal(summarize(out.items).change, 300);
});

test('denomination task keys carry a scope; older keys default to all', () => {
  assert.deepEqual(Object.keys(DENOMINATION_SCOPES), ['all', 'metadata', 'quick', 'standard-extra', 'deep-extra']);
  assert.equal(taskKeyOf('denomination-data', 'DENOM_001'), 'denomination-data:all:DENOM_001');
  assert.equal(taskKeyOf('denomination-data', 'DENOM_001', 'quick'), 'denomination-data:quick:DENOM_001');
  assert.equal(taskKeyOf('question-content', 'GOD_01'), 'question-content:GOD_01');
  assert.deepEqual(parseTaskKey('denomination-data:quick:DENOM_001'), {
    ok: true,
    phase: 'denomination-data',
    id: 'DENOM_001',
    entity: 'denomination',
    scope: 'quick',
  });
  assert.deepEqual(parseTaskKey('denomination-data:DENOM_001'), {
    ok: true,
    phase: 'denomination-data',
    id: 'DENOM_001',
    entity: 'denomination',
    scope: 'all',
  });
  assert.equal(parseTaskKey('denomination-data:weekly:DENOM_001').ok, false);
  assert.equal(parseTaskKey('question-content:quick:GOD_01').ok, false);
  assert.deepEqual(parseTaskKey('question-content:GOD_01'), {
    ok: true,
    phase: 'question-content',
    id: 'GOD_01',
    entity: 'question',
  });
});

test('reviewer comments are stored per item without touching the decision', () => {
  const base = normalizeItems([{ key: 'c', target: 'question:text', label: 'Wording', before: 'Old', value: 'New', rationale: 'clearer', score: 5 }]);
  assert.equal(base.ok, true);
  assert.equal(base.items[0].comment, '');
  assert.equal(commentedCount(base.items), 0);

  const noted = applyDecisions(base.items, { c: { comment: '  Please double-check the wording.  ' } });
  assert.equal(noted.ok, true);
  assert.equal(noted.items[0].decision, 'pending');
  assert.equal(noted.items[0].comment, 'Please double-check the wording.');
  assert.equal(commentedCount(noted.items), 1);

  const decided = applyDecisions(noted.items, { c: { decision: 'implement', comment: 'Looks right' } });
  assert.equal(decided.ok, true);
  assert.equal(decided.items[0].decision, 'implement');
  assert.equal(decided.items[0].comment, 'Looks right');

  // A decision-only update keeps the comment; a comment-only update keeps
  // the decision and any apply receipt.
  const applied = decided.items.map((item) => ({ ...item, appliedAt: '2026-01-01T00:00:00.000Z' }));
  const renoted = applyDecisions(applied, { c: { comment: 'Typo fixed later' } });
  assert.equal(renoted.items[0].decision, 'implement');
  assert.equal(renoted.items[0].appliedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(renoted.items[0].comment, 'Typo fixed later');
  const flipped = applyDecisions(renoted.items, { c: 'not_implement' });
  assert.equal(flipped.items[0].decision, 'not_implement');
  assert.equal(flipped.items[0].appliedAt, null);
  assert.equal(flipped.items[0].comment, 'Typo fixed later');
  const sameAgain = applyDecisions(applied, { c: 'implement' });
  assert.equal(sameAgain.items[0].appliedAt, '2026-01-01T00:00:00.000Z');

  assert.equal(applyDecisions(base.items, { c: { comment: 42 } }).ok, false);
  assert.equal(applyDecisions(base.items, { c: { comment: 'x'.repeat(2001) } }).ok, false);
  assert.equal(applyDecisions(base.items, { c: { decision: 'maybe' } }).ok, false);
  assert.equal(applyDecisions(base.items, { c: {} }).ok, false);
  assert.equal(applyDecisions(base.items, { c: { unexpected: 'x' } }).ok, false);
  assert.equal(applyDecisions(base.items, { missing: { comment: 'x' } }).ok, false);
  assert.equal(applyDecisions(base.items, { c: 42 }).ok, false);
});
