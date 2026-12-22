import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canonical,
  effectiveValue,
  findGold,
  loadGold,
  normaliseText,
  scoreReview,
  tokenSimilarity,
} from '../scripts/eval-gold.mjs';
import {
  VERIFIER_INSTRUCTIONS,
  buildVerifierPacket,
  readVerdicts,
  scoreVerdicts,
} from '../scripts/verifier-packet.mjs';

const golds = loadGold();
const fixture = golds.find((g) => g.gold.taskKey === 'denomination-data:quick:DENOM_001');

test('gold fixture set ships a DENOM_001 quick gold with every target unique', () => {
  assert.ok(fixture, 'fixture exists');
  const gold = fixture.gold;
  assert.equal(gold.phase, 'denomination-data');
  assert.equal(gold.scope, 'quick');
  assert.equal(gold.items.length, 127);
  assert.equal(new Set(gold.items.map((i) => i.target)).size, 127);
  const cats = gold.items.reduce((m, i) => {
    const k = i.target.startsWith('denomination:') ? 'profile' : i.target.split(':')[2];
    m[k] = (m[k] ?? 0) + 1;
    return m;
  }, {});
  assert.deepEqual(cats, { profile: 7, answer_text: 30, option_ids: 30, certainty: 30, tolerance: 30 });
});

test('a review matching the gold scores 100% on items and stances', () => {
  const review = {
    taskKey: fixture.gold.taskKey,
    items: fixture.gold.items.map((i) => ({ ...i, before: i.value, kind: 'keep', decision: 'implement' })),
  };
  const r = scoreReview(review, fixture.gold);
  assert.equal(r.accuracy, 1);
  assert.equal(r.stance.accuracy, 1);
  assert.equal(r.textSimilarity, 1);
  assert.equal(r.missing, 0);
  assert.equal(r.diffs.length, 0);
});

test('a changed certainty lowers stance and certainty accuracy', () => {
  const items = fixture.gold.items.map((i) => ({ ...i, before: i.value, decision: 'implement' }));
  const target = items.find((i) => i.target === 'answer:CHR_01:certainty');
  const original = target.value;
  target.value = original === 'Certain' ? 'Leaning' : 'Certain';
  const r = scoreReview({ taskKey: fixture.gold.taskKey, items }, fixture.gold);
  assert.equal(r.stance.matched, 29);
  assert.equal(r.stance.questions, 30);
  assert.equal(r.byField.certainty.matched, 29);
  assert.equal(r.diffs.length, 1);
  assert.equal(r.diffs[0].target, target.target);
});

test('a not_implement item contributes its before value, pending contributes value', () => {
  const goldVal = 'Leaning';
  const item = { target: 'answer:Q:certainty', before: goldVal, value: 'Certain', decision: 'not_implement' };
  assert.equal(effectiveValue(item), goldVal);
  assert.equal(effectiveValue({ ...item, decision: 'pending' }), 'Certain');
  assert.equal(effectiveValue({ ...item, decision: 'implement' }), 'Certain');
});

test('text comparison ignores case, punctuation and whitespace; similarity is Jaccard', () => {
  assert.equal(normaliseText('  The Lord’s Supper, a fellowship. '), normaliseText("the lord's supper a fellowship"));
  assert.equal(tokenSimilarity('a fellowship of local churches', 'a fellowship of local churches'), 1);
  assert.equal(tokenSimilarity('a b', 'c d'), 0);
  assert.ok(tokenSimilarity('a b c', 'a b d') > 0 && tokenSimilarity('a b c', 'a b d') < 1);
});

test('canonical JSON ignores key order but not array order', () => {
  assert.equal(canonical({ a: 1, b: [1, 2] }), canonical({ b: [1, 2], a: 1 }));
  assert.notEqual(canonical({ a: [1, 2] }), canonical({ a: [2, 1] }));
});

test('findGold matches by taskKey and returns null otherwise', () => {
  assert.equal(findGold({ taskKey: 'denomination-data:quick:DENOM_001' }, golds), fixture.gold);
  assert.equal(findGold({ taskKey: 'denomination-data:quick:DENOM_999' }, golds), null);
});

const sampleReview = {
  taskKey: 'denomination-data:quick:DEMO_01',
  phase: 'denomination-data',
  scope: 'quick',
  items: [
    {
      key: 'q:Q1:answer_text',
      target: 'answer:Q1:answer_text',
      label: 'Q1 answer text',
      before: 'Old text',
      value: 'New text',
      kind: 'change',
      score: 8,
      rationale: 'SECRET-DRAFTER-REASONING',
      decision: 'implement',
      sources: [{ title: 'Source A', url: 'https://example.org/a', strength: 'primary' }],
    },
    {
      key: 'q:Q1:certainty',
      target: 'answer:Q1:certainty',
      label: 'Q1 certainty',
      before: 'Leaning',
      value: 'Leaning',
      kind: 'keep',
      score: 2,
      rationale: 'clean',
      decision: 'implement',
      sources: [],
    },
  ],
};

const sampleBrief = {
  record: {
    questions: [
      {
        id: 'Q1',
        full_text: 'What is Q1?',
        options: [{ id: 'O1', answer_text: 'Option one', theological_label: 'Label' }],
      },
    ],
  },
};

test('blind packet carries only cards, strips drafter reasoning and attaches question context', () => {
  const packet = buildVerifierPacket(sampleReview, sampleBrief);
  assert.equal(packet.instructions, VERIFIER_INSTRUCTIONS);
  assert.equal(packet.items.length, 1);
  const item = packet.items[0];
  assert.equal(item.key, 'q:Q1:answer_text');
  assert.deepEqual(item.evidence, [{ title: 'Source A', url: 'https://example.org/a', strength: 'primary' }]);
  assert.equal(item.question.text, 'What is Q1?');
  assert.equal(item.question.options[0].answer_text, 'Option one');
  const text = JSON.stringify(packet);
  assert.ok(!text.includes('SECRET-DRAFTER-REASONING'));
  assert.ok(!/"(rationale|score|decision|comment)"/.test(text));
  const all = buildVerifierPacket(sampleReview, null, { all: true });
  assert.equal(all.items.length, 2);
  assert.equal(all.items[0].question, undefined);
});

test('verdict scoring reports agreement and overrides', () => {
  const packet = buildVerifierPacket(sampleReview, sampleBrief);
  const r = scoreVerdicts(
    packet,
    { verdicts: [{ key: 'q:Q1:answer_text', verdict: 'not_implement', reason: 'citation mismatch' }] },
    sampleReview,
  );
  assert.equal(r.items, 1);
  assert.equal(r.counts.overturnToReject, 1);
  assert.equal(r.agreement, 0);
  assert.equal(r.overrides[0].reason, 'citation mismatch');
  const agree = scoreVerdicts(
    packet,
    [{ key: 'q:Q1:answer_text', verdict: 'implement' }],
    sampleReview,
  );
  assert.equal(agree.counts.agreedImplement, 1);
  assert.equal(agree.agreement, 1);
  assert.equal(agree.overrides.length, 0);
});

test('verdict reader validates shape and rejects duplicates', () => {
  assert.throws(() => readVerdicts({ nope: [] }));
  assert.throws(() => readVerdicts([{ key: 'a', verdict: 'maybe' }]));
  assert.throws(() =>
    readVerdicts([
      { key: 'a', verdict: 'implement' },
      { key: 'a', verdict: 'implement' },
    ]),
  );
  assert.equal(readVerdicts([{ key: 'a', verdict: 'implement' }]).get('a').verdict, 'implement');
});

test('blind packet attaches the answer co-evidence and certainty cap to certainty/tolerance items', () => {
  const review = structuredClone(sampleReview);
  review.items.push(
    { key: 'q:Q1:tolerance', target: 'answer:Q1:tolerance', label: 'Q1 tolerance', before: 'Discerning', value: 'Discerning', kind: 'keep', score: 2, decision: 'implement', sources: [] },
    { key: 'q:Q2:certainty', target: 'answer:Q2:certainty', label: 'Q2 certainty', before: 'Leaning', value: 'Leaning', kind: 'keep', score: 8, decision: 'implement', sources: [] },
    { key: 'q:Q2:answer_text', target: 'answer:Q2:answer_text', label: 'Q2 answer text', before: 'A', value: 'A', kind: 'keep', score: 8, decision: 'implement', sources: [{ title: 'Source B', url: 'https://example.org/b' }] },
  );
  const packet = buildVerifierPacket(review, null, { all: true });
  const cert = packet.items.find((i) => i.target === 'answer:Q1:certainty');
  assert.deepEqual(cert.evidence, [{ title: 'Source A', url: 'https://example.org/a', strength: 'primary' }]);
  assert.equal(cert.certainty_cap, 'Certain');
  const tol = packet.items.find((i) => i.target === 'answer:Q1:tolerance');
  assert.equal(tol.evidence.length, 1);
  assert.equal(tol.certainty_cap, undefined);
  assert.ok(!JSON.stringify(packet).includes('SECRET-DRAFTER-REASONING'));
  // Legacy citations without a recorded strength can be completed from the strength map (Q2 → secondary).
  const enriched = buildVerifierPacket(review, null, { all: true, strengths: { 'Source B': 'secondary' } });
  const cert2 = enriched.items.find((i) => i.target === 'answer:Q2:certainty');
  assert.equal(cert2.evidence.length, 1);
  assert.equal(cert2.evidence[0].strength, 'secondary');
  assert.equal(cert2.certainty_cap, 'Pretty Sure');
  const cert2NoMap = packet.items.find((i) => i.target === 'answer:Q2:certainty');
  assert.equal(cert2NoMap.certainty_cap, null);
});
