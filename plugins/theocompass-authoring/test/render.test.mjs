import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildChecklistSpec, isSkim, san, skimSummary } from '../lib/render.js';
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

test('skimmed items (score 0-3) are listed, carded items are not', () => {
  const items = [
    makeItem({ key: 'skim.one', label: 'Skim One', score: 3, target: 'hidden:Super_Nat', before: 80, value: 'N/A' }),
    makeItem({ key: 'card.one', label: 'Card One', score: 4 }),
    makeItem({ key: 'card.two', label: 'Card Two', score: 9 }),
    makeItem({ key: 'legacy.one', label: 'Legacy unscored', score: undefined }),
  ];
  const spec = buildChecklistSpec(makeReview(items));
  const cards = spec.items.filter((node) => node.type === 'card');
  assert.deepEqual(cards.map((card) => card.title.split(' · ')[1]), ['Card One', 'Card Two', 'Legacy unscored']);
  const lists = spec.items.filter((node) => node.type === 'list');
  assert.equal(lists.length, 1);
  assert.equal(lists[0].items.length, 1);
  assert.match(lists[0].items[0], /^CHANGE · Skim One \[3\/10\] — weight 80 → N\/A$/);
  assert.ok(isSkim(items[0]) && !isSkim(items[1]) && !isSkim(items[3]));
  // The skimmed item has no form controls at all.
  const flat = JSON.stringify(spec);
  assert.equal(flat.includes('d_hidden_Super_Nat'), false);
  assert.equal(flat.includes('c_skim_one'), false);
  // The submit action only carries carded items and the overall note.
  const submit = spec.items.at(-1);
  assert.equal(submit.type, 'submit');
  assert.equal(submit.action, 'save_question_hidden_GOD_01');
  assert.ok(spec.items.some((node) => node.type === 'textarea' && node.id === 'review_note'));
  // Intro mentions the skim count and that skims are taken as Implement.
  const intro = spec.items.find((node) => node.type === 'text' && node.size === 'body').content;
  assert.match(intro, /1 skimmable item is shown only as a plain list \(no checklist controls\)/);
  assert.match(flat, /never as checklist cards|plain list/);
  assert.match(flat, /recorded as Implement unless your overall note/);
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
