import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  existingCitationProposals,
  inferredTargets,
  lazySilenceQuestionIds,
  legacyDirtyQuestionIds,
  reworkTargets,
  rowToProposals,
  validateReply,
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


test('inferredTargets: rows whose answer cites an inferred basis, within scope', () => {
  const db = fixture();
  db.prepare('insert into denomination_answers values (?, ?, ?, ?)').run('DENOM_001', 'Q_STANDARD', 'Pretty Sure', 'Discerning');
  db.prepare("insert into source_refs (row_id, table_name, field_name, citation_text, url, is_inferred, source_strength) values (?, ?, ?, ?, ?, ?, ?)")
    .run('DENOM_001|Q_STANDARD', 'denomination_answers', 'answer', 'Inference explanation for a standard-only row', null, 1, 'inferred');
  const known = new Set(['Q_LAZY', 'Q_REAL', 'Q_LONG', 'Q_CONCAT', 'Q_UNCITED', 'Q_CLEAN', 'Q_STANDARD']);
  // Q_LAZY has an inferred citation; Q_REAL/Q_CLEAN have written citations only.
  assert.deepEqual(inferredTargets(db, 'DENOM_001', 'quick', (qid) => known.has(qid)).sort(), ['Q_LAZY']);
  assert.deepEqual(inferredTargets(db, 'DENOM_001', 'standard', (qid) => known.has(qid)).sort(), ['Q_LAZY', 'Q_STANDARD']);
});

test('validateReply: inferred certainty may be N, L, P or C; tolerance spans all five tiers; explanation is specific and 10-25 words', () => {
  const questions = new Map([['Q1', { id: 'Q1', options: [{ id: 'Q1_A01' }, { id: 'Q1_A02' }] }]]);
  const targets = { D: ['Q1'] };
  const good = 'Historians reconstruct their general afterlife framework from their strict adherence to Second Temple Judaism and rejection of Pauline theology';
  const pack = {
    errors: [],
    catalogue: new Map([['S1', { id: 'S1', citation: 'Against Heresies I.25', url: 'https://example.org/ah', strength: 'primary' }]]),
    ledger: new Map([['Q1', { qid: 'Q1', question: '?', sources: [], inference: good }]]),
  };
  const run = (row) => validateReply({ D: [row] }, ['D'], targets, questions, 'quick', { D: pack });
  for (const c of ['N', 'L', 'P', 'C']) {
    assert.equal(run(['Q1', c, 'D', ['Q1_A01'], 'why the body holds this stance', good]).ok, true, 'certainty ' + c + ' should be allowed');
  }
  for (const t of ['S', 'O', 'D', 'H', 'E']) {
    for (const c of ['N', 'L', 'P', 'C']) {
      assert.equal(run(['Q1', c, t, ['Q1_A01'], 'why the body holds this stance', good]).ok, true, `inferred ${c} may carry tolerance ${t}`);
    }
  }
  assert.equal(run(['Q1', 'C', 'D', ['Q1_A01'], 'why the body holds this stance', good]).ok, true, 'Certain is allowed for a strong inference');
  assert.ok(run(['Q1', 'P', 'D', ['Q1_A01'], 'w', good]).errors.some((e) => /cannot be Certain/.test(e)) === false);
  assert.equal(run(['Q1', 'L', 'D', ['Q1_A01'], 'w', 'Too short']).ok, false, 'short explanation rejected');
  assert.equal(run(['Q1', 'L', 'D', ['Q1_A01'], 'w', 'No attestation for this question in the researched sources — silence inferred']).ok, false, 'silence-inferred / no attestation wording rejected');
  assert.equal(run(['Q1', 'L', 'D', ['Q1_A01'], 'w', 'Inferred from context for this body because it is a family tradition']).ok, false, 'generic context wording rejected');
  assert.equal(run(['Q1', 'L', 'D', ['Q1_A01'], 'w', good]).ok, true, 'the exact specific pack explanation is accepted');
  assert.equal(run(['Q1', 'N', 'D', [], 'w', good]).ok, true, 'a specific silence explanation copied from the pack is accepted');
  const tooLong = run(['Q1', 'L', 'D', ['Q1_A01'], 'w', good + ' and this extra tail makes the explanation much longer than the concise sentence the reader asked for here']);
  assert.equal(tooLong.ok, false, 'an explanation over 25 words is rejected');
  assert.ok(tooLong.errors.some((e) => /max 25/.test(e)), 'the rejection names the 25-word limit');
});

test('validateReply + rowToProposals: pack-listed sources make a row sourced (never inferred); C is allowed with any source class', () => {
  const questions = new Map([['Q1', { id: 'Q1', options: [{ id: 'Q1_A01', answer_text: 'Stance one' }, { id: 'Q1_A02', answer_text: 'Stance two' }] }]]);
  const targets = { D: ['Q1'] };
  const catalogue = new Map([
    ['S1', { id: 'S1', citation: 'Against Heresies I.25', url: 'https://example.org/ah', strength: 'primary' }],
    ['S2', { id: 'S2', citation: 'A secondary summary', url: 'https://example.org/sec', strength: 'secondary' }],
  ]);
  const make = (sources) => ({
    D: { errors: [], catalogue, ledger: new Map([['Q1', { qid: 'Q1', question: '?', sources, inference: sources.length ? '' : 'They rejected the Creator and its rites, so they refused its oaths and its civic religion.' }]]) },
  });
  const row = ['Q1', 'C', 'D', ['Q1_A01'], 'the body holds a primary-attested stance', '—'];
  const ok = validateReply({ D: [row] }, ['D'], targets, questions, 'quick', make(['S1']));
  assert.equal(ok.ok, true, ok.errors.join('; '));
  assert.deepEqual(ok.parsed.D[0].sourceRefs, [{ id: 'S1', citation: 'Against Heresies I.25', url: 'https://example.org/ah', strength: 'primary' }]);
  assert.equal(ok.parsed.D[0].inference, false);
  const props = rowToProposals(ok.parsed.D[0], questions.get('Q1'));
  assert.deepEqual(props[0].sources, [{ title: 'Against Heresies I.25', url: 'https://example.org/ah', strength: 'primary' }]);
  assert.equal(props[0].sources[0].inferred, undefined);
  // A sourced row may not carry an inference basis.
  const withBasis = validateReply({ D: [row.slice(0, 5).concat(['They probably reject images because the demiurge is evil.'])] }, ['D'], targets, questions, 'quick', make(['S1']));
  assert.ok(withBasis.errors.some((e) => /must be "—"/.test(e)));
  // Secondary-only source may be Certain: source strength does not cap certainty.
  const sec = validateReply({ D: [row] }, ['D'], targets, questions, 'quick', make(['S2']));
  assert.equal(sec.ok, true, sec.errors.join('; '));
  assert.equal(sec.parsed.D[0].c, 'Certain');
  assert.deepEqual(sec.parsed.D[0].sourceRefs, [{ id: 'S2', citation: 'A secondary summary', url: 'https://example.org/sec', strength: 'secondary' }]);
  // Inferred row must copy the pack's basis verbatim; a reworded basis is rejected.
  const inf = validateReply({ D: [['Q1', 'L', 'D', ['Q1_A01'], 'w', 'A different paraphrase about rejecting the Creator and its rites and oaths.']] }, ['D'], targets, questions, 'quick', make([]));
  assert.ok(inf.errors.some((e) => /must match the pack/.test(e)));
});

test('validateReply: compact 5-element replies inherit provenance and basis from the pack (saves output tokens)', () => {
  const questions = new Map([['Q1', { id: 'Q1', options: [{ id: 'Q1_A01', answer_text: 'Stance one' }, { id: 'Q1_A02', answer_text: 'Stance two' }] }]]);
  const targets = { D: ['Q1'] };
  const basis = 'They rejected the Creator and its rites, so they refused its oaths and its civic religion.';
  const catalogue = new Map([['S1', { id: 'S1', citation: 'Against Heresies I.25', url: 'https://example.org/ah', strength: 'primary' }]]);
  const packs = {
    D: { errors: [], catalogue, ledger: new Map([['Q1', { qid: 'Q1', question: '?', sources: [], inference: basis }]]) },
  };
  const v = validateReply({ D: [['Q1', 'L', 'D', ['Q1_A01'], 'a concise reason']] }, ['D'], targets, questions, 'quick', packs);
  assert.equal(v.ok, true, v.errors.join('; '));
  assert.equal(v.parsed.D[0].basis, basis);
  assert.equal(v.parsed.D[0].inference, true);
  const props = rowToProposals(v.parsed.D[0], questions.get('Q1'));
  assert.deepEqual(props[0].sources, [{ title: basis, inferred: true }]);
  // Sourced rows derive a sourced provenance with no basis echo.
  const sourced = validateReply(
    { D: [['Q1', 'C', 'D', ['Q1_A01'], 'a concise reason']] },
    ['D'], targets, questions, 'quick',
    { D: { errors: [], catalogue, ledger: new Map([['Q1', { qid: 'Q1', sources: ['S1'], inference: '' }]]) } },
  );
  assert.equal(sourced.ok, true, sourced.errors.join('; '));
  assert.equal(sourced.parsed.D[0].inference, false);
  assert.equal(sourced.parsed.D[0].basis, '');
  assert.equal(sourced.parsed.D[0].sourceRefs[0].citation, 'Against Heresies I.25');
  // Legacy 6-element replies remain accepted.
  const legacy = validateReply({ D: [['Q1', 'L', 'D', ['Q1_A01'], 'w', basis]] }, ['D'], targets, questions, 'quick', packs);
  assert.equal(legacy.ok, true, legacy.errors.join('; '));
});
