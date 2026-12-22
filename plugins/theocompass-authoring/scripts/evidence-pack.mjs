#!/usr/bin/env node
/**
 * Evidence-pack skeleton generator (v2).
 *
 * Reads the local D1 snapshot (read-only) and writes the mechanical parts of an
 * evidence pack: identity card, the quick-scope question ledger with the
 * current answer, certainty/tolerance and cited sources + strength. The
 * researcher then fills the "Official / primary sources" and "Gaps" sections
 * from verified documents. Nothing here is research; it is a starting sheet.
 *
 * Usage:
 *   node scripts/evidence-pack.mjs DENOM_032 [--out docs/evidence-packs/DENOM_032.md] [--db <sqlite path>]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Locate the local miniflare D1 database (read-only). */
export function findLocalDb(root = ROOT) {
  const base = join(root, 'theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
  if (!existsSync(base)) return null;
  const hit = readdirSync(base).find((f) => f.endsWith('.sqlite'));
  return hit ? join(base, hit) : null;
}

function query(db, sql) {
  const out = execFileSync('sqlite3', ['-json', db, sql], { encoding: 'utf8' }).trim();
  return out === '' ? [] : JSON.parse(out);
}

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Build the markdown skeleton for one denomination id. */
export function buildEvidenceSkeleton(db, id) {
  const rows = query(db, `select id,name,family,founded_year,region_origin,description,est_members_global,is_active from denominations where id='${id.replace(/'/g, "''")}'`);
  if (rows.length === 0) throw new Error(`denomination not found: ${id}`);
  const d = rows[0];
  const qs = query(
    db,
    `select a.question_id, qu.full_text, a.certainty, a.tolerance,
       (select s.answer_text from denomination_selected_options s where s.denomination_id=a.denomination_id and s.question_id=a.question_id limit 1) as answer_text
     from denomination_answers a join questions qu on qu.id=a.question_id
     where a.denomination_id='${id}' and qu.include_quick=1 order by qu.id`,
  );
  const refs = query(db, `select row_id, citation_text, url, source_strength from source_refs where table_name='denomination_answers' and row_id like '${id}|%' order by id`);
  const refsBy = {};
  for (const r of refs) (refsBy[r.row_id] ??= []).push(r);
  const out = [];
  out.push(`# Evidence pack — ${id} ${d.name}`, '', 'Status: **skeleton** (researcher must fill sections marked TODO and mark every unverified candidate).', '', '## 1. Identity card', '');
  out.push(`- **Name:** ${d.name}`, `- **Family:** ${d.family}`, `- **Founded:** ${d.founded_year}`, `- **Region of origin:** ${d.region_origin}`, `- **Estimated members (global):** ${d.est_members_global}`, `- **Active:** ${d.is_active ? 'yes' : 'no'}`, '');
  out.push('**Self-description (data):** ' + d.description, '');
  out.push('## 2. Official / primary sources', '', 'TODO: researcher — official websites, confessions/catechisms, edition/date, URL, retrieval date and what each is authoritative for, each with a strength label from §3.3.', '');
  out.push('## 3. Question ledger (quick scope)', '', '| Q | Question | Current certainty / tolerance | Current answer | Evidence (citation_text — strength) |', '|---|---|---|---|---|');
  for (const r of qs) {
    const rs = refsBy[`${id}|${r.question_id}`] ?? [];
    const ev = rs.map((x) => `${esc(x.citation_text)} (${x.source_strength || 'secondary'})`).join('; ') || '**no citation**';
    out.push(`| ${r.question_id} | ${esc(r.full_text)} | ${esc(r.certainty)} / ${esc(r.tolerance)} | ${esc(r.answer_text)} | ${ev} |`);
  }
  out.push('', '## 4. Gaps, cautions and open questions', '', 'TODO: researcher — questions with no written source yet, wording that outruns the evidence, inferred items. NEVER fill a gap with silence by default: silence is not a neutral midpoint. For each unattested question: seek a solid secondary source, then infer the most probable stance from the denomination\'s context. An inferred stance selects an option (it is NOT silence), carries the risk certainty Not Sure, Leaning or Pretty Sure according to how strongly the context supports it (never Certain — Certain needs a primary/strong_secondary source), and its inferred citation text is a concise specific 10-25 word explanation of WHY the stance follows from this body\'s known history, authorities, practices or explicit rejections; inference limits certainty only, never importance, so choose the tolerance across the full range from Extremely Accepting (non-essential) to Salvation issue (core dogma) for the most probable stance; never "no attestation", "inferred from context" or "silence inferred". Record a silence only when the most probable stance is genuinely silence (the question does not apply, or the tradition rejects its premise), leave the answer blank, and say why.', '');
  return { markdown: out.join('\n') + '\n', questions: qs.length, refs: refs.length, denomination: d };
}

function main(argv) {
  const args = { id: null, out: null, db: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--out') args.out = resolve(argv[++i] ?? '');
    else if (a === '--db') args.db = resolve(argv[++i] ?? '');
    else if (!a.startsWith('--')) args.id = a;
  }
  if (!args.id) {
    console.error('Usage: node scripts/evidence-pack.mjs <DENOM_ID> [--out <file>] [--db <sqlite>]');
    return 1;
  }
  const db = args.db ?? findLocalDb();
  if (!db || !existsSync(db)) {
    console.error('Local D1 sqlite not found; pass --db.');
    return 1;
  }
  const { markdown, questions, refs, denomination } = buildEvidenceSkeleton(db, args.id);
  const out = args.out ?? join(ROOT, 'docs/evidence-packs', `${args.id}.md`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, markdown);
  console.log(`Wrote ${out}: ${denomination.name} — ${questions} quick questions, ${refs} cited rows.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
