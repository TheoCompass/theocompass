import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { autoApproveClean, buildChecklistSpec, flaggedTargets, isAutoItem, isCardItem, san, skimSummary } from '../lib/render.js';
import { ANSWER_CSV_RELATIVE, loadAnswerTexts, parseAnswerTexts, parseCsv } from '../lib/answer-text.js';

function makeItem(over = {}) {
  return {
    key: 'hidden.theol',
    target: 'hidden:Theol_Cons_Lib',
    label: 'Theology weight',
    kind: 'change',
    before: 50,
    value: 60,
    rationale: 'because the list spreads',
    score: 5,
    sources: [{ title: 'TheoCompass rules', url: 'https://example.org/rules' }],
    ...over,
  };
}

function makeReview(items) {
  return { taskKey: 'question-hidden:GOD_01', id: 'GOD_01', phase: 'question-hidden', note: '', items };
}

test('only judgment or hard rule-error items become cards; clean, soft-warned and unscored items are listed', () => {
  const items = [
    makeItem({
      key: 'auto.one', target: 'question:text', label: 'Clean wording', kind: 'change', score: 6,
      before: 'What is your view of God?', value: 'What is your view of God.', rationale: 'Plain wording that fits the limits.',
    }),
    makeItem({
      key: 'soft.one', target: 'option:GOD_01_A02:answer_text', label: 'Soft-warned answer', kind: 'change', score: 1,
      before: 'One God in three modes', value: 'God is one being who exists eternally in three distinct persons',
      rationale: 'Extra words carry the eternal existence claim.',
    }),
    makeItem({
      key: 'card.judgment', target: 'option:GOD_01_A01:answer_text', label: 'Judgment call', kind: 'change', score: 9,
      before: 'God is one being', value: 'God is a single being', rationale: 'Judgment: which wording is clearer.',
    }),
    makeItem({
      key: 'card.flagged', target: 'option:GOD_01_A01:description', label: 'Flagged description', kind: 'change', score: 2,
      before: 'God is a single being.', value: 'God is the Trinity.', rationale: 'Reworded.',
    }),
    makeItem({
      key: 'legacy.one', target: 'option:GOD_01_A02:theological_label', label: 'Legacy unscored', kind: 'keep', score: undefined,
      before: 'Modalist', value: 'Modalist', rationale: 'Label names the tradition; kept.',
    }),
  ];
  const review = { taskKey: 'question-content:GOD_01', id: 'GOD_01', phase: 'question-content', note: '', items };
  const flagged = flaggedTargets(review);
  // Only hard errors (severity error) flag a target; the 11-word answer only draws a soft warning.
  assert.ok(flagged.has('option:god_01_a01:description'));
  assert.equal(flagged.has('option:god_01_a02:answer_text'), false);

  const spec = buildChecklistSpec(review);
  const cards = spec.items.filter((node) => node.type === 'card');
  assert.deepEqual(cards.map((card) => card.title.split(' · ')[1]), ['Judgment call', 'Flagged description']);
  assert.match(cards[0].title, /score 9\/10 — read closely and decide/);
  // A rule error cards an item even at low attention.
  assert.match(cards[1].title, /score 2\/10 — low attention \(listed unless a rule error flags it\) · flagged by authoring_technical_word/);
  const lists = spec.items.filter((node) => node.type === 'list');
  assert.equal(lists.length, 1);
  assert.equal(lists[0].items.length, 3);
  assert.match(lists[0].items[0], /^CHANGE · Clean wording \[6\/10\] — What is your view of God\? → What is your view of God\.$/);
  assert.match(lists[0].items[1], /^CHANGE · Soft-warned answer \[1\/10\]/);
  assert.match(lists[0].items[2], /^KEEP · Legacy unscored — kept: Modalist$/);
  assert.ok(isAutoItem(items[0], flagged) && isAutoItem(items[1], flagged) && isAutoItem(items[4], flagged));
  assert.ok(isCardItem(items[2], flagged) && isCardItem(items[3], flagged));
  // Only carded items have form controls; the listed items have none.
  const flat = JSON.stringify(spec);
  assert.equal(flat.includes('d_auto_one'), false);
  assert.equal(flat.includes('c_auto_one'), false);
  assert.equal(flat.includes('d_soft_one'), false);
  assert.equal(flat.includes('d_legacy_one'), false);
  assert.equal(flat.includes('"d_card_judgment"'), true);
  assert.equal(flat.includes('"d_card_flagged"'), true);
  assert.equal(flat.includes('c_card_judgment'), true);
  // The submit action carries carded item fields and the overall note.
  const submit = spec.items.at(-1);
  assert.equal(submit.type, 'submit');
  assert.equal(submit.action, 'save_question_content_GOD_01');
  assert.ok(spec.items.some((node) => node.type === 'textarea' && node.id === 'review_note'));
  // Intro mentions the exception rule and the auto-handled count.
  const intro = spec.items.find((node) => node.type === 'text' && node.size === 'body').content;
  assert.match(intro, /2 items are shown as cards for review \(1 judgment item scored 7-10, 1 flagged by a rule error\)/);
  assert.match(intro, /3 other items are shown only as a plain list \(no checklist controls\) and taken as Implement when you submit/);
  assert.match(flat, /7-10 read closely and decide \(card\) · below 7 deterministic-clean \(plain list\) — unless a deterministic rule error flags the item, which always makes it a card/);
  assert.match(flat, /Soft warnings \(e\.g\. preferred length\) and unscored legacy items never open a card/);
  assert.match(flat, /recorded as Implement unless your overall note asks for details or a different decision/);
});

test('autoApproveClean approves only pending deterministic-clean items not explicitly decided; a note pauses it', () => {
  const items = [
    makeItem({ key: 'auto.clean', target: 'question:text', label: 'Clean', kind: 'change', score: 5, decision: 'pending', before: 'A', value: 'B' }),
    makeItem({ key: 'auto.explicit', target: 'option:GOD_01_A01:answer_text', label: 'Explicit', kind: 'change', score: 3, decision: 'pending', value: 'God is one being' }),
    makeItem({ key: 'card.judgment', target: 'option:GOD_01_A01:answer_text', label: 'Judgment', kind: 'change', score: 8, decision: 'pending', value: 'God is one being' }),
    makeItem({ key: 'card.flagged', target: 'option:GOD_01_A01:description', label: 'Flagged', kind: 'change', score: 2, decision: 'pending', value: 'God is the Trinity.' }),
    makeItem({ key: 'declined', target: 'option:GOD_01_A02:description', label: 'Declined', kind: 'change', score: 2, decision: 'not_implement', value: 'God exists as three distinct persons.' }),
  ];
  // auto.explicit still carries a clean target; deciding a different key must not shield it.
  items[1].target = 'option:GOD_01_A02:answer_text';
  items[1].value = 'God is three persons';
  const passed = autoApproveClean('question-content', items, { decidedKeys: ['other.key'], note: '' });
  assert.deepEqual(passed.autoApproved, ['auto.clean', 'auto.explicit']);
  const byKey = Object.fromEntries(passed.items.map((item) => [item.key, item]));
  assert.equal(byKey['auto.clean'].decision, 'implement');
  assert.equal(byKey['auto.clean'].auto, true);
  assert.equal(byKey['auto.explicit'].decision, 'implement');
  assert.equal(byKey['card.judgment'].decision, 'pending');
  assert.equal(byKey['card.flagged'].decision, 'pending');
  assert.equal(byKey.declined.decision, 'not_implement');
  // Explicit submission for an auto item keeps the explicit choice instead of overriding it.
  const explicit = autoApproveClean('question-content', items, { decidedKeys: ['auto.clean'], note: '' });
  assert.deepEqual(explicit.autoApproved, ['auto.explicit']);
  assert.equal(explicit.items.find((i) => i.key === 'auto.clean').decision, 'pending');
  // A non-empty overall note pauses auto-approval so the reviewer's note can be handled first.
  const paused = autoApproveClean('question-content', items, { decidedKeys: [], note: 'please explain the clean wording' });
  assert.deepEqual(paused.autoApproved, []);
  assert.equal(paused.items.find((i) => i.key === 'auto.clean').decision, 'pending');
  // The input array is not mutated.
  assert.equal(items[0].decision, 'pending');
});

test('all-skim checklists keep the note + submit and render no cards', () => {
  const spec = buildChecklistSpec(makeReview([makeItem({ score: 0 }), makeItem({ key: 'b', score: 2 })]));
  assert.equal(spec.items.filter((node) => node.type === 'card').length, 0);
  assert.equal(spec.items.at(-1).type, 'submit');
  assert.ok(spec.items.some((node) => node.type === 'textarea' && node.id === 'review_note'));
});

test('scoring tables show the answer text from the CSV map, never the bare option id', () => {
  const answerTexts = new Map([
    ['GOD_01_A01', 'One God existing as three distinct, equal persons'],
    ['GOD_01_A02', 'God is one person who has manifested in three modes'],
  ]);
  const item = makeItem({
    key: 'scoring.theol',
    target: 'scoring:Theol_Cons_Lib',
    label: 'Answer scoring — Theology',
    kind: 'change',
    before: [
      { option_id: 'GOD_01_A01', score: 30 },
      { option_id: 'GOD_01_A02', score: 60 },
    ],
    value: [
      { option_id: 'GOD_01_A01', score: 40 },
      { option_id: 'GOD_01_A02', score: 60 },
    ],
    score: 8,
  });
  const spec = buildChecklistSpec(makeReview([item]), { answerTexts });
  const card = spec.items.find((node) => node.type === 'card');
  const table = card.items.find((node) => node.type === 'table');
  assert.deepEqual(table.columns, ['#', 'Answer', 'Current', 'Proposed']);
  assert.deepEqual(table.rows[0], ['A01', 'One God existing as three distinct, equal persons', '30', '40']);
  assert.deepEqual(table.rows[1], ['A02', 'God is one person who has manifested in three modes', '60', '60']);
  // No duplicated "Review score" keyvalue: the score is only in the card title.
  assert.equal(card.items.some((node) => node.type === 'keyvalue'), false);
  assert.match(card.title, /score 8\/10 — read closely and decide/);
  // Legacy saved answer_text is used when the CSV has no row; option id is the last resort.
  const legacy = buildChecklistSpec(
    makeReview([
      { ...item, value: [{ option_id: 'GOD_01_A01', answer_text: 'Legacy text', score: 40 }] },
      { ...item, key: 'scoring.other', value: [{ option_id: 'GOD_01_A09', score: 80 }], before: null, kind: 'keep' },
    ]),
  );
  const tables = legacy.items.filter((node) => node.type === 'card').map((c) => c.items.find((n) => n.type === 'table'));
  assert.equal(tables[0].rows[0][1], 'Legacy text');
  assert.equal(tables[1].rows[0][1], 'GOD_01_A09');
  assert.deepEqual(tables[1].columns, ['#', 'Answer', 'Score 0-100']);
});

test('skimming a scoring list summarises changed answers compactly', () => {
  const item = makeItem({
    key: 'scoring.counter',
    target: 'scoring:Counter_Pro_Modern',
    score: 2,
    before: [
      { option_id: 'GOD_01_A01', score: 0 },
      { option_id: 'GOD_01_A02', score: 30 },
      { option_id: 'GOD_01_A03', score: 0 },
    ],
    value: [
      { option_id: 'GOD_01_A01', score: 0 },
      { option_id: 'GOD_01_A02', score: 30 },
      { option_id: 'GOD_01_A03', score: 40 },
    ],
  });
  assert.equal(skimSummary(item), '1/3 answer scores changed: A03 0→40');
  const kept = { ...item, kind: 'keep' };
  assert.equal(skimSummary(kept), '3 answer scores kept');
  assert.equal(skimSummary(makeItem({ target: 'hidden:Cult', value: 'N/A', before: 30 })), 'weight 30 → N/A');
  assert.equal(skimSummary(makeItem({ target: 'option:GOD_01_A01:answer_text', before: 'long old text', value: 'new text' })), 'long old text → new text');
});

test('axis cards show the dimension weight and the full answer-scoring table together', () => {
  const answerTexts = new Map([
    ['GOD_01_A01', 'One God existing as three distinct, equal persons'],
    ['GOD_01_A02', 'God is one person who has manifested in three modes'],
  ]);
  const scoring = [
    { option_id: 'GOD_01_A01', score: 30 },
    { option_id: 'GOD_01_A02', score: 60 },
  ];
  const item = makeItem({
    key: 'axis.Theol_Cons_Lib',
    target: 'axis:Theol_Cons_Lib',
    label: 'Theology — weight + answer scoring',
    kind: 'change',
    before: { hidden: 85, scoring },
    value: { hidden: 70, scoring: [{ option_id: 'GOD_01_A01', score: 40 }, { option_id: 'GOD_01_A02', score: 60 }] },
    score: 8,
  });
  const spec = buildChecklistSpec(makeReview([item]), { answerTexts });
  const card = spec.items.find((node) => node.type === 'card');
  assert.match(card.title, /weight \+ answer scoring/);
  const weight = card.items.find((node) => node.type === 'keyvalue');
  assert.deepEqual(weight.pairs, [{ key: 'Dimension weight', value: '85 → 70' }]);
  const tables = card.items.filter((node) => node.type === 'table');
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].columns, ['#', 'Answer', 'Current', 'Proposed']);
  assert.deepEqual(tables[0].rows[0], ['A01', 'One God existing as three distinct, equal persons', '30', '40']);
  assert.deepEqual(tables[0].rows[1], ['A02', 'God is one person who has manifested in three modes', '60', '60']);
  // One item keeps one pair of review controls — the decision covers both halves.
  assert.equal(card.items.filter((node) => node.type === 'textarea').length, 1);
  assert.equal(card.items.filter((node) => node.type === 'segmented-control').length, 1);

  // A kept axis shows the weight as kept and a 3-column table.
  const kept = buildChecklistSpec(
    makeReview([{ ...item, key: 'axis.Social_Cons_Lib', target: 'axis:Social_Cons_Lib', kind: 'keep', before: { hidden: 'N/A', scoring }, value: { hidden: 'N/A', scoring } }]),
    { answerTexts },
  );
  const keptCard = kept.items.find((node) => node.type === 'card');
  assert.deepEqual(keptCard.items.find((node) => node.type === 'keyvalue').pairs, [{ key: 'Dimension weight (kept)', value: 'N/A' }]);
  assert.deepEqual(keptCard.items.find((node) => node.type === 'table').columns, ['#', 'Answer', 'Score 0-100']);
});

test('skimming an axis item summarises the weight and answer-score changes together', () => {
  const scoring = [
    { option_id: 'GOD_01_A01', score: 0 },
    { option_id: 'GOD_01_A02', score: 30 },
    { option_id: 'GOD_01_A03', score: 0 },
  ];
  const axis = makeItem({
    key: 'axis.Counter_Pro_Modern',
    target: 'axis:Counter_Pro_Modern',
    score: 2,
    before: { hidden: 42, scoring },
    value: { hidden: 'N/A', scoring: [{ option_id: 'GOD_01_A01', score: 0 }, { option_id: 'GOD_01_A02', score: 30 }, { option_id: 'GOD_01_A03', score: 40 }] },
  });
  assert.equal(skimSummary(axis), 'weight 42 → N/A; 1/3 answer scores changed: A03 0→40');
  const kept = { ...axis, kind: 'keep', before: { hidden: 'N/A', scoring: axis.value.scoring }, value: axis.value };
  assert.equal(skimSummary(kept), 'weight kept at N/A; 3 answer scores kept');
});

test('sanitizes keys the same way for cards and the submit action', () => {
  assert.equal(san('scoring.Theol_Cons_Lib'), 'scoring_Theol_Cons_Lib');
  assert.equal(san('denomination-data:quick:DENOM_001'), 'denomination_data_quick_DENOM_001');
});

test('parseCsv handles quoted commas, doubled quotes, embedded newlines and CRLF', () => {
  const rows = parseCsv('Answer_ID,Answer\r\nA01,"One God, three persons"\r\nA02,"He said ""hello""\nand left"\r\nA03,Plain\r\n');
  assert.deepEqual(rows, [
    ['Answer_ID', 'Answer'],
    ['A01', 'One God, three persons'],
    ['A02', 'He said "hello"\nand left'],
    ['A03', 'Plain'],
  ]);
  const map = parseAnswerTexts('\uFEFFAnswer_ID,Question_ID,Answer\nA01,Q,"One, two"\nA02,Q,""\n');
  assert.deepEqual([...map.entries()], [['A01', 'One, two'], ['A02', '']]);
  assert.equal(parseAnswerTexts('something,else\nA,B\n').size, 0);
});

test('loadAnswerTexts reads the workspace answer matrix and reloads after an edit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-answer-text-'));
  try {
    assert.equal((await loadAnswerTexts(dir)).size, 0);
    const path = join(dir, ANSWER_CSV_RELATIVE);
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(path, 'Answer_ID,Answer\nGOD_01_A01,"One God, three persons"\nGOD_01_A02,Modes\n', 'utf8');
    const first = await loadAnswerTexts(dir);
    assert.equal(first.get('GOD_01_A01'), 'One God, three persons');
    assert.equal(first.get('GOD_01_A02'), 'Modes');
    // Rewrite with a different size so the mtime/size cache key changes.
    await writeFile(path, 'Answer_ID,Answer\nGOD_01_A01,"Edited, longer answer text"\n', 'utf8');
    const second = await loadAnswerTexts(dir);
    assert.equal(second.get('GOD_01_A01'), 'Edited, longer answer text');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
