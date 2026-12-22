#!/usr/bin/env node
/**
 * Evidence-pack skeleton generator (v3) and structured-pack parser.
 *
 * Reads the local D1 snapshot (read-only) and writes the mechanical parts of an
 * evidence pack in the structured Markdown-table format:
 *   §2 Source catalogue (ID, Citation, URL, Strength, Authoritative for)
 *   §3 Question ledger (Q, Question, Sources, Inference / basis)
 *
 * That pair of tables is the single source of truth for provenance: a row that
 * names real catalogue source IDs in `Sources` is sourced (never labelled
 * inferred); a row with `—` in `Sources` carries a specific contextual inference
 * basis instead. Nothing here is research; it is a starting sheet.
 *
 * Usage:
 *   node scripts/evidence-pack.mjs DENOM_032 [--out docs/evidence-packs/DENOM_032.md] [--db <sqlite path>]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const STRENGTHS = new Set(['primary', 'strong_secondary', 'secondary', 'contested']);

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
const unesc = (s) => String(s ?? '').replace(/\\\|/g, '|').trim();
const plain = (s) => String(s ?? '').replace(/[—–-]/g, '').trim();

function splitRow(line) {
  return line.split(/(?<!\\)\|/).slice(1, -1).map((c) => unesc(c));
}

function isSeparator(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c.replace(/\s/g, '')));
}

/** Parse the structured §§2–3 tables of a reviewed evidence pack. */
export function parseEvidencePack(md) {
  const lines = String(md ?? '').split(/\r?\n/);
  const errors = [];
  const statusLine = lines.find((l) => l.startsWith('Status:')) ?? '';
  const sections = {};
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^##\s+(\d)\.\s/);
    if (m) { cur = m[1]; sections[cur] = []; continue; }
    if (cur) sections[cur].push(line);
  }
  const ident = {};
  for (const l of sections['1'] ?? []) {
    const m = l.match(/^- \*\*([^*]+):\*\*\s*(.+)$/);
    if (m) ident[m[1].trim()] = m[2].trim();
  }
  const selfDesc = (sections['1'] ?? []).find((l) => l.startsWith('**Self-description'));
  if (selfDesc) ident['Self-description'] = selfDesc.replace(/^\*\*Self-description[^*]*\*\*\s*/, '').trim();

  const tableLines = (key) => (sections[key] ?? []).filter((l) => l.trim().startsWith('|'));

  // §2 Source catalogue
  const catalogue = new Map();
  const catLines = tableLines('2');
  if (catLines.length === 0) {
    errors.push('§2 Source catalogue table is missing');
  } else {
    const header = splitRow(catLines[0]);
    const col = (name, alt) => {
      const i = header.findIndex((h) => h.toLowerCase() === name.toLowerCase() || (alt && alt.test(h)));
      if (i < 0) errors.push(`§2 Source catalogue is missing column ${name}`);
      return i;
    };
    const iId = col('ID');
    const iCitation = col('Citation');
    const iUrl = col('URL');
    const iStrength = col('Strength');
    const iAuth = col('Authoritative for', /^authoritative/i);
    for (const line of catLines.slice(1)) {
      const cells = splitRow(line);
      if (isSeparator(cells)) continue;
      const id = (cells[iId] ?? '').trim();
      if (!/^S\d+$/.test(id)) { if (id && !/^[—-]+$/.test(id)) errors.push(`§2 invalid source ID ${JSON.stringify(id)}`); continue; }
      if (catalogue.has(id)) { errors.push(`§2 duplicate source ID ${id}`); continue; }
      const citation = (cells[iCitation] ?? '').trim();
      const url = (cells[iUrl] ?? '').trim();
      const strength = (cells[iStrength] ?? '').trim();
      const authoritativeFor = (cells[iAuth] ?? '').trim();
      if (!citation) errors.push(`§2 ${id}: Citation is required`);
      if (!/^https?:\/\/\S+$/i.test(url)) errors.push(`§2 ${id}: URL must be an http(s) URL`);
      if (!STRENGTHS.has(strength)) errors.push(`§2 ${id}: Strength must be primary|strong_secondary|secondary|contested`);
      catalogue.set(id, { id, citation, url, strength, authoritativeFor });
    }
  }

  // §3 Question ledger
  const ledger = new Map();
  const ledLines = tableLines('3');
  if (ledLines.length === 0) {
    errors.push('§3 Question ledger table is missing');
  } else {
    const header = splitRow(ledLines[0]);
    const iQ = header.findIndex((h) => /^Q$/i.test(h));
    const iQuestion = header.findIndex((h) => /^Question$/i.test(h));
    const iSources = header.findIndex((h) => /^Sources$/i.test(h));
    const iInference = header.findIndex((h) => /^Inference(\s*\/\s*(basis|explanation|reason))?$/i.test(h));
    if (iQ < 0) errors.push('§3 Question ledger is missing column Q');
    if (iQuestion < 0) errors.push('§3 Question ledger is missing column Question');
    if (iSources < 0) errors.push('§3 Question ledger is missing column Sources');
    if (iInference < 0) errors.push('§3 Question ledger is missing column Inference (or Inference / basis)');
    for (const line of ledLines.slice(1)) {
      const cells = splitRow(line);
      if (isSeparator(cells)) continue;
      const qid = (cells[iQ] ?? '').trim();
      if (!/^[A-Z]{2,4}_\d{2}$/.test(qid)) { if (qid && !/^[—-]+$/.test(qid)) errors.push(`§3 invalid question ID ${JSON.stringify(qid)}`); continue; }
      if (ledger.has(qid)) { errors.push(`§3 duplicate question ${qid}`); continue; }
      const question = (cells[iQuestion] ?? '').trim();
      const rawSources = plain(cells[iSources] ?? '');
      let sources = [];
      if (rawSources) {
        sources = rawSources.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
        for (const s of sources) if (!catalogue.has(s)) errors.push(`§3 ${qid}: source ${s} is not in the §2 catalogue`);
      }
      let inference = String(cells[iInference] ?? '').replace(/\s+/g, ' ').trim();
      if (/^[—–-]$/.test(inference)) inference = '';
      if (sources.length > 0 && inference) {
        errors.push(`§3 ${qid}: row names real sources (${sources.join(', ')}) and must not carry an inference basis; inference only applies when Sources is —`);
      }
      if (sources.length === 0 && !inference) errors.push(`§3 ${qid}: Sources is — so an Inference / basis explanation is required`);
      if (sources.length === 0 && /^TODO\b/i.test(inference)) errors.push(`§3 ${qid}: Inference / basis is still a TODO`);
      ledger.set(qid, { qid, question, sources, inference });
    }
  }
  return { status: statusLine, ident, catalogue, ledger, errors };
}

/** Build the structured markdown skeleton for one denomination id. */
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
  const refs = query(db, `select row_id, citation_text, url, source_strength, is_inferred from source_refs where table_name='denomination_answers' and row_id like '${id}|%' order by id`);
  const refsBy = {};
  for (const r of refs) (refsBy[r.row_id] ??= []).push(r);

  const catalogue = new Map();
  const idFor = (r) => {
    const key = [r.citation_text, r.url ?? '', r.source_strength || 'secondary'].join('\u0000');
    for (const [sid, entry] of catalogue) if (entry.key === key) return sid;
    const sid = `S${catalogue.size + 1}`;
    catalogue.set(sid, {
      key,
      citation: String(r.citation_text ?? '').trim(),
      url: String(r.url ?? '').trim(),
      strength: r.source_strength || 'secondary',
      authoritativeFor: '',
    });
    return sid;
  };

  const out = [];
  out.push(`# Evidence pack — ${id} ${d.name}`, '', 'Status: **skeleton** (researcher must fill the source catalogue and every ledger row; Sources and Inference are mutually exclusive).', '', '## 1. Identity card', '');
  out.push(`- **Name:** ${d.name}`, `- **Family:** ${d.family}`, `- **Founded:** ${d.founded_year}`, `- **Region of origin:** ${d.region_origin}`, `- **Estimated members (global):** ${d.est_members_global}`, `- **Active:** ${d.is_active ? 'yes' : 'no'}`, '');
  out.push('**Self-description (data):** ' + d.description, '');
  out.push('## 2. Source catalogue', '', '| ID | Citation | URL | Strength | Authoritative for |', '|---|---|---|---|---|');
  const qCells = [];
  for (const r of qs) {
    const rs = refsBy[`${id}|${r.question_id}`] ?? [];
    const real = rs.filter((x) => !x.is_inferred);
    const inferred = rs.filter((x) => x.is_inferred);
    const ids = [...new Set(real.map((x) => idFor(x)))];
    for (const sid of ids) {
      const c = catalogue.get(sid);
      if (!out.some((l) => l.startsWith(`| ${sid} |`))) {
        out.push(`| ${sid} | ${esc(c.citation)} | ${esc(c.url)} | ${esc(c.strength)} | ${esc(c.authoritativeFor || '—')} |`);
      }
    }
    const sourcesCell = ids.length > 0 ? ids.join(', ') : '—';
    const inferenceCell = ids.length > 0
      ? '—'
      : inferred.length > 0
        ? esc(inferred.map((x) => x.citation_text).join(' '))
        : 'TODO: cite source IDs from §2, or write a specific 10–25 word contextual inference explanation and leave Sources as —';
    qCells.push(`| ${r.question_id} | ${esc(r.full_text)} | ${sourcesCell} | ${inferenceCell} |`);
  }
  out.push('', '## 3. Question ledger (quick scope)', '', '| Q | Question | Sources | Inference / basis |', '|---|---|---|---|', ...qCells);
  out.push('', '## 4. Gaps, cautions and open questions', '', 'TODO: researcher — verify every source and attribution in §2–§3. A row that lists catalogue IDs in Sources is sourced and must not carry an inference basis; a row with — in Sources must carry a specific contextual inference explanation. Inference certainty may be Not Sure, Leaning or Pretty Sure (never Certain); silence is recorded only when silence is itself the most probable stance, with its reason in Inference / basis.', '');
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
