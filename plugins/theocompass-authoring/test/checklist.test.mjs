import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASES,
  applyDecisions,
  approvedUnapplied,
  normalizeItems,
  normalizeSources,
  parseTaskKey,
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
  const base = { key: 'a', target: 'hidden:Theol_Cons_Lib', label: 'Theology', value: 20, rationale: 'because', sources: ['Some work https://example.org'] };
  const ok = normalizeItems([base]);
  assert.equal(ok.ok, true);
  assert.equal(ok.items[0].decision, 'pending');
  assert.match(ok.items[0].sources[0].title, /https:\/\/example\.org/);

  const missing = normalizeItems([{ ...base, rationale: '  ' }]);
  assert.equal(missing.ok, false);
  assert.match(missing.errors[0], /rationale/);

  const dup = normalizeItems([base, { ...base, value: 30 }]);
  assert.equal(dup.ok, false);
  assert.match(dup.errors[0], /duplicate key/);

  const noValue = normalizeItems([{ key: 'a', target: 't', label: 'l', rationale: 'r' }]);
  assert.equal(noValue.ok, false);
  assert.match(noValue.errors[0], /value/);

  const empty = normalizeItems([]);
  assert.equal(empty.ok, false);
});

test('normalizeSources accepts strings and {title,url} and rejects non-http urls', () => {
  assert.deepEqual(normalizeSources(['Book']), [{ title: 'Book' }]);
  assert.deepEqual(normalizeSources([{ title: 'Site', url: 'https://example.org/a' }]), [
    { title: 'Site', url: 'https://example.org/a' },
  ]);
  assert.equal(normalizeSources([{ title: 'x', url: 'javascript:alert(1)' }]), null);
  assert.equal(normalizeSources([42]), null);
});

test('applyDecisions stores implement / not_implement and resets appliedAt', () => {
  const { items } = normalizeItems([
    { key: 'a', target: 't', label: 'A', value: 1, rationale: 'r' },
    { key: 'b', target: 't2', label: 'B', value: 2, rationale: 'r' },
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
  const changed = { key: 'c', target: 'question:text', label: 'Wording', before: 'Old', value: 'New', rationale: 'clearer' };
  const same = { key: 'k', target: 'option:A:answer_text', label: 'Answer', before: 'Same', value: 'Same', rationale: 'fits' };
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

  const keepNoBefore = normalizeItems([{ key: 'x', target: 't', label: 'L', value: 'v', rationale: 'r', kind: 'keep', before: 'v' }]);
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
    rationale: 'r',
  }));
  const out = normalizeItems(items);
  assert.equal(out.ok, true);
  assert.equal(out.items.length, 300);
  assert.equal(summarize(out.items).change, 300);
});
