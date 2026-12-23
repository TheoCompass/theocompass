#!/usr/bin/env node
/**
 * Compact research-worker prompt for the cheapest evidence-pack workflow.
 *
 * The expensive batch-11 run let each worker browse and read pages in dozens of
 * steps. This prompt instead asks one worker to:
 *   1. call the `research` tool once per denomination (depth 2) in ONE step;
 *   2. write all complete packs in ONE step;
 *   3. validate once with onepass.mjs and fix only reported errors.
 *
 * Usage:
 *   node scripts/research-pack.mjs prompt --ids DENOM_033,DENOM_034 --out /tmp/research-A.txt
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const PACK_DIR = join(ROOT, 'docs/evidence-packs');
const D1_DIR = join(ROOT, 'theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject');

function dbPath() {
  if (process.env.THEOCOMPASS_DB) return process.env.THEOCOMPASS_DB;
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith('.sqlite'));
  if (files.length === 0) throw new Error('no local D1 sqlite under ' + D1_DIR);
  // Miniflare keeps several object files here (some empty); pick the one that
  // actually holds the schema instead of trusting readdir order.
  for (const f of files) {
    try {
      const db = new DatabaseSync(join(D1_DIR, f), { readOnly: true });
      const hasSchema = db.prepare("select 1 from sqlite_master where type = 'table' and name = 'questions'").get();
      db.close();
      if (hasSchema) return join(D1_DIR, f);
    } catch {
      // not a usable database file — try the next one
    }
  }
  throw new Error('no local D1 sqlite file with the questions table under ' + D1_DIR);
}

function clip(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
}

const INSTRUCTIONS = [
  '# Task: write REVIEWED evidence packs (cheapest protocol)',
  'You are the researcher. Keep this job under FIVE assistant steps and minimal tokens.',
  '',
  '## Mandatory protocol',
  '1. In YOUR FIRST STEP issue one `research` call per denomination, all in that same message, each with `depth: 2` and a question asking for PRIMARY sources with citations and URLs on that body\'s beliefs and practices (authority/scripture, God/Christ, salvation, church, sacraments, worship, eschatology, ethics). Example question: "Primary sources with exact citations and URLs for <Name>: beliefs on authority, God, salvation, church, sacraments, worship, end times and ethics." Do not issue any other web/tool calls.',
  '2. In YOUR NEXT STEP write the complete pack file for every denomination (one `write` call per file, all in the same step). Never re-read a pack you just wrote.',
  '3. Run the validation command once per denomination (listed below). Fix ONLY the errors it reports, then validate again.',
  '4. Reply with one line: DONE <ids> — pack(s) written and validated. If truly blocked, reply BLOCKED followed by one sentence.',
  'Forbidden: additional searches after step 1, web_fetch/page reads, shell crawling, editing unrelated files, long commentary, repeated validation after success.',
  '',
  '## Pack format (exactly these tables; one §3 row per quick question id)',
  '# Evidence pack — <ID> <Name>',
  'Status: **reviewed evidence ledger (quick scope) — structured single source of truth — 2026-12-22**',
  '',
  '## 1. Identity card',
  '- **Name:** …',
  '- **Family:** …',
  '- **Founded:** …',
  '- **Region of origin:** …',
  '- **Estimated members (global):** …',
  '- **Active:** yes|no',
  '**Self-description (data):** …',
  '',
  '## 2. Source catalogue',
  '| ID | Citation | URL | Strength | Authoritative for |',
  '|---|---|---|---|---|',
  '| S1 | Author, Work, locus | https://… | primary | short description |',
  '',
  '## 3. Question ledger (quick scope)',
  '| Q | Question | Sources | Inference / basis |',
  '|---|---|---|---|',
  '| GOD_01 | <question text> | S1 | — |',
  '| SCR_01 | <question text> | — | Specific 10–25 word explanation of WHY the body probably holds this stance, drawn from its known history, authorities, practices or explicit rejections. |',
  '',
  '## Format rules (binding)',
  '- Every quick question id in the question bank must appear exactly once in §3, in the bank order. Copy the question text into the Question column.',
  '- §2 columns must be exactly ID, Citation, URL, Strength, Authoritative for. Strength is one of primary, strong_secondary, secondary, contested. URLs must be real http(s) URLs from your research brief; never invent or guess a URL, title or quote. If you cannot source a row from a real catalogue entry, omit it from §2 and use — in Sources.',
  '- §3 Sources: catalogue IDs (e.g. S1 or S1, S3) ONLY when the research evidence actually assigns that source to the question; then Inference / basis must be —. Sources — means the row is INFERRED: write a specific 10–25 word inference basis explaining WHY from this body\'s known history/authorities/practices/rejections. No URLs, no generic phrases ("no attestation", "silence inferred", "inferred from context", "not mentioned").',
  '- Use 4–10 sources. Prefer primary sources (patristic texts, councils, official documents, foundational texts); secondary modern references are allowed when clearly labelled. Keep "Authoritative for" short (<=15 words).',
  '- Do not add §4 or extra prose unless needed; an optional single caveat line is enough.',
  '- Output compact rows (accuracy over volume). Use pipes escaped as \\| inside cells.',
].join('\n');

export function buildResearchPrompt(ids) {
  const db = new DatabaseSync(dbPath(), { readOnly: true });
  const questions = db
    .prepare('select id, full_text from questions where include_quick = 1 order by display_order_quick')
    .all();
  const blocks = ids.map((id) => {
    const d = db
      .prepare('select id, name, family, founded_year, region_origin, description, est_members_global, is_active from denominations where id = ?')
      .get(id);
    if (!d) throw new Error('unknown denomination ' + id);
    const packFile = join(PACK_DIR, `${id}.md`);
    const existing = existsSync(packFile)
      ? `\nAn existing skeleton at docs/evidence-packs/${id}.md may be overwritten with your completed pack.`
      : '';
    return [
      `### ${id} — ${d.name}`,
      `File to write: docs/evidence-packs/${id}.md`,
      `Identity: Name ${d.name}; Family ${d.family}; Founded ${d.founded_year}; Region ${d.region_origin}; Estimated members ${d.est_members_global}; Active ${d.is_active ? 'yes' : 'no'}`,
      `Description: ${clip(d.description, 480)}`,
      `Validate: node plugins/theocompass-authoring/scripts/onepass.mjs prompt --ids ${id} --scope quick --mode full --out /tmp/check-${id}.txt`,
    ].join('\n');
  });
  const bank = questions.map((q) => `${q.id}: ${q.full_text}`).join('\n');
  return [INSTRUCTIONS, '', '## Question bank (quick scope)', '', bank, '', '## Denominations to research', '', ...blocks, ''].join('\n');
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (name, def) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : def;
  };
  const ids = String(arg('ids', '')).split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) {
    console.error('usage: research-pack.mjs prompt --ids DENOM_033,DENOM_034 [--out file]');
    return 2;
  }
  const text = buildResearchPrompt(ids);
  const out = arg('out');
  if (out) {
    writeFileSync(resolve(out), text);
    console.error(`wrote ${out} (${text.length} chars, ~${Math.round(text.length / 4)} tokens)`);
  } else process.stdout.write(text + '\n');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
