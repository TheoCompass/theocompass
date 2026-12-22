import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEvidenceSkeleton, parseEvidencePack } from '../scripts/evidence-pack.mjs';

function makeDb() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-pack-'));
  const db = join(dir, 'fixture.sqlite');
  execFileSync('sqlite3', [db, `
    create table denominations (id text primary key, name text, family text, founded_year text, region_origin text, description text, est_members_global numeric, is_active integer);
    create table questions (id text primary key, full_text text, include_quick integer);
    create table denomination_answers (denomination_id text, question_id text, certainty text, tolerance text);
    create table denomination_selected_options (denomination_id text, question_id text, answer_text text, answer_option_id text, answer_option_ids text);
    create table source_refs (id integer primary key autoincrement, table_name text, row_id text, field_name text, citation_text text, url text, source_strength text, is_inferred integer default 0);
    insert into denominations values ('DENOM_X','Test Church|Latin','Test family','c. 1900','Nowhere','A description',1234,1);
    insert into questions values ('Q_01','What is the test question?',1);
    insert into questions values ('Q_DEEP','Deep-only question',0);
    insert into denomination_answers values ('DENOM_X','Q_01','Pretty Sure','Discerning');
    insert into denomination_selected_options values ('DENOM_X','Q_01','The test answer','Q_01_A01',null);
    insert into source_refs(table_name,row_id,field_name,citation_text,url,source_strength,is_inferred) values ('denomination_answers','DENOM_X|Q_01','answer','Acts 2:42 | NRSVUE','https://example.org/acts','primary',0);
    insert into source_refs(table_name,row_id,field_name,citation_text,url,source_strength,is_inferred) values ('denomination_answers','OTHER|Q_01','answer','Should not appear','https://example.org/x','secondary',0);
  `], { encoding: 'utf8' });
  return { dir, db };
}

test('evidence-pack skeleton: identity, quick rows, escaped pipes and per-row evidence', () => {
  const { dir, db } = makeDb();
  try {
    const r = buildEvidenceSkeleton(db, 'DENOM_X');
    assert.equal(r.questions, 1);
    assert.equal(r.refs, 1);
    assert.match(r.markdown, /^# Evidence pack — DENOM_X Test Church\|Latin/);
    assert.match(r.markdown, /Status: \*\*skeleton\*\*/);
    assert.match(r.markdown, /c\. 1900/);
    assert.match(r.markdown, /\| ID \| Citation \| URL \| Strength \| Authoritative for \|/);
    assert.match(r.markdown, /\| S1 \| Acts 2:42 \\\| NRSVUE \| https:\/\/example\.org\/acts \| primary \| — \|/);
    assert.match(r.markdown, /\| Q \| Question \| Sources \| Inference \/ basis \|/);
    assert.match(r.markdown, /\| Q_01 \| What is the test question\? \| S1 \| — \|/);
    assert.doesNotMatch(r.markdown, /Q_DEEP/);
    assert.doesNotMatch(r.markdown, /Should not appear/);
    assert.equal((r.markdown.match(/^\| Q_/gm) ?? []).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('evidence-pack skeleton rejects an unknown denomination id', () => {
  const { dir, db } = makeDb();
  try {
    assert.throws(() => buildEvidenceSkeleton(db, 'DENOM_NOPE'), /denomination not found/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseEvidencePack: sourced rows never carry an inference basis; inferred rows need a specific basis', () => {
  const md = `# pack
Status: **reviewed**
## 2. Source catalogue
| ID | Citation | URL | Strength | Authoritative for |
|---|---|---|---|---|
| S1 | Irenaeus AH I.25 | https://example.org/ah | primary | Carpocrates |
## 3. Question ledger (quick scope)
| Q | Question | Sources | Inference / basis |
|---|---|---|---|
| QA_01 | What? | S1 | — |
| QA_02 | Why? | — | Carpocratians rejected the Creator's world, so they refused its oaths and rites. |
`;
  const good = parseEvidencePack(md);
  assert.deepEqual(good.errors, []);
  assert.deepEqual(good.ledger.get('QA_01').sources, ['S1']);
  assert.equal(good.ledger.get('QA_01').inference, '');
  assert.equal(good.ledger.get('QA_02').sources.length, 0);
  assert.match(good.ledger.get('QA_02').inference, /rejected the Creator/);
  const bad = parseEvidencePack(md.replace('| QA_01 | What? | S1 | — |', '| QA_01 | What? | S1 | inferred from context |'));
  assert.ok(bad.errors.some((e) => /must not carry an inference basis/.test(e)));
  const unknown = parseEvidencePack(md.replace('| S1 | — |', '| S9 | — |'));
  assert.ok(unknown.errors.some((e) => /not in the §2 catalogue/.test(e)));
});
