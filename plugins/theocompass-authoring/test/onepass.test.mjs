import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  existingCitationProposals,
  lazySilenceQuestionIds,
  legacyDirtyQuestionIds,
  reworkTargets,
  rowToProposals,
} from '../scripts/onepass.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    create table questions (id text primary key, full_text text, include_quick integer, include_standard integer, display_order_quick integer);
    create table answer_options (id text primary key, question_id text, answer_text text);
    create table denomination_answers (denomination_id text, question_id text, certainty text, tolerance text);
    create table denomination_selected_options (denomination_id text, question_id text, answer_text text, answer_option_id text);
    create table source_refs (id integer primary key, row_id text, table_name text, field_name text, citation_text text, url text, is_inferred integer, source_strength text);
  `);
  const q = db.prepare('insert into questions values (?, ?, ?, ?, ?)');
  q.run('Q_LAZY', 'Lazy?', 1, 0, 1);
  q.run('Q_REAL', 'Real?', 1, 0, 2);
  q.run('Q_LONG', 'Long?', 1, 0, 3);
  q.run('Q_CONCAT', 'Concat?', 1, 0, 4);
  q.run('Q_UNCITED', 'Uncited?', 1, 0, 5);
  q.run('Q_CLEAN', 'Clean?', 1, 0, 6);
  q.run('Q_STANDARD', 'Standard only?', 0, 1, 7);
  const o = db.prepare('insert into answer_options values (?, ?, ?)');
  o.run('Q_LAZY_A01', 'Q_LAZY', 'First stance');
  o.run('Q_CLEAN_A01', 'Q_CLEAN', 'A clean, brief stance of the body');
  o.run('Q_CLEAN_A02', 'Q_CLEAN', 'Another stance');
  const a = db.prepare('insert into denomination_answers values (?, ?, ?, ?)');
  for (const qid of ['Q_LAZY', 'Q_REAL']) a.run('DENOM_001', qid, 'Not Sure', 'Discerning');
  const s = db.prepare('insert into denomination_selected_options values (?, ?, ?, ?)');
  s.run('DENOM_001', 'Q_LONG', 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen', 'Q_LONG_A01');
  s.run('DENOM_001', 'Q_CONCAT', 'First stance, Second stance', null);
  s.run('DENOM_001', 'Q_UNCITED', 'An uncited but short stance', 'Q_UNCITED_A01');
  s.run('DENOM_001', 'Q_CLEAN', 'A clean, brief stance of the body', 'Q_CLEAN_A01');
  s.run('DENOM_001', 'Q_STANDARD', 'A standard-only legacy row', 'Q_STANDARD_A01');
  const r = db.prepare('insert into source_refs (row_id, table_name, field_name, citation_text, url, is_inferred, source_strength) values (?, ?, ?, ?, ?, ?, ?)');
  r.run('DENOM_001|Q_LAZY', 'denomination_answers', 'answer', 'No attestation found — silence inferred', null, 1, 'inferred');
  r.run('DENOM_001|Q_REAL', 'denomination_answers', 'answer', 'Council of Somewhere, canon 3', 'https://example.org/c', 0, 'primary');
  r.run('DENOM_001|Q_CLEAN', 'denomination_answers', 'answer', 'Council of Somewhere, canon 4', 'https://example.org/d', 0, 'primary');
  r.run('DENOM_001|Q_UNCITED', 'denomination_answers', 'certainty', 'a stray certainty note, not an answer citation', null, 0, 'secondary');
  return db;
}

test('lazySilenceQuestionIds: only silences whose only citation is the "No attestation" note', () => {
  const db = fixture();
  assert.deepEqual(lazySilenceQuestionIds(db, 'DENOM_001'), ['Q_LAZY']);
});

test('legacyDirtyQuestionIds: overlong, concatenated, uncited and only quick scope', () => {
  const db = fixture();
  const dirty = legacyDirtyQuestionIds(db, 'DENOM_001', 'quick').sort();
  assert.deepEqual(dirty, ['Q_CONCAT', 'Q_LONG', 'Q_UNCITED']);
});

test('reworkTargets: union of lazy silences and legacy dirty rows, filtered to known questions', () => {
  const db = fixture();
  const known = new Set(['Q_LAZY', 'Q_REAL', 'Q_LONG', 'Q_CONCAT', 'Q_UNCITED', 'Q_CLEAN']);
  const targets = reworkTargets(db, 'DENOM_001', 'quick', (qid) => known.has(qid)).sort();
  assert.deepEqual(targets, ['Q_CONCAT', 'Q_LAZY', 'Q_LONG', 'Q_UNCITED']);
  // A caller validating against a narrower bank drops rows outside it instead of failing.
  const narrowed = reworkTargets(db, 'DENOM_001', 'quick', (qid) => qid === 'Q_LAZY');
  assert.deepEqual(narrowed, ['Q_LAZY']);
});

test('rowToProposals: answered inferred row maps option text, Leaning certainty and inferred citation', () => {
  const question = { id: 'Q_CLEAN', options: [{ id: 'Q_CLEAN_A01', answer_text: 'A clean, brief stance of the body' }, { id: 'Q_CLEAN_A02', answer_text: 'Another stance' }] };
  const props = rowToProposals({ qid: 'Q_CLEAN', c: 'Leaning', t: 'Discerning', opts: ['Q_CLEAN_A01'], why: 'Reformed family DNA', basis: 'Westminster Confession 14.2' }, question);
  assert.equal(props.length, 4);
  assert.equal(props[0].target, 'answer:Q_CLEAN:answer_text');
  assert.equal(props[0].value, 'A clean, brief stance of the body');
  assert.deepEqual(props[0].sources, [{ title: 'Westminster Confession 14.2', inferred: true }]);
  assert.deepEqual(props[1].value, ['Q_CLEAN_A01']);
  assert.equal(props[2].value, 'Leaning');
  assert.equal(props[3].value, 'Discerning');
  // Citations are only attached to answer items, never certainty/tolerance.
  assert.equal(props[2].sources, undefined);
  assert.equal(props[3].sources, undefined);
});

test('rowToProposals: genuine silence keeps blank text and empty option ids', () => {
  const props = rowToProposals({ qid: 'Q_LAZY', c: 'Certain', t: 'Opposed', opts: [], why: 'Rejects the premise', basis: 'Hostile to the question category' }, { id: 'Q_LAZY', options: [] });
  assert.equal(props[0].value, '');
  assert.deepEqual(props[1].value, []);
  assert.equal(props[2].value, 'Certain');
  assert.equal(props[3].value, 'Opposed');
});

test('existingCitationProposals: carries stored citations only for untouched answered rows', () => {
  const db = fixture();
  const questions = [{ id: 'Q_CLEAN' }, { id: 'Q_REAL' }, { id: 'Q_LAZY' }];
  const out = existingCitationProposals(db, 'DENOM_001', questions, new Set(['Q_LAZY']));
  // Q_CLEAN is an untouched answered row with stored citations → carried;
  // Q_REAL is a silence row (no selected option) → not an answered row;
  // Q_LAZY is being reworked → skipped so its new inferred citation wins.
  assert.equal(out.length, 1);
  assert.equal(out[0].target, 'answer:Q_CLEAN:answer_text');
  assert.deepEqual(out[0].sources, [{ title: 'Council of Somewhere, canon 4', url: 'https://example.org/d', strength: 'primary' }]);
});
