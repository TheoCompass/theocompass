#!/usr/bin/env node
/**
 * Evidence excerpts (cost round).
 *
 * Splits a researched evidence pack (docs/evidence-packs/<ID>.md) into one compact
 * excerpt per question: the pack's ledger row for that question, only the §4 caution
 * lines that name it, and the §2 sources its evidence points at. A drafter can open
 * the excerpt for the handful of rows that need judgment instead of reading the
 * whole pack (26–54 KB in the pilot).
 *
 * Nothing here decides anything; every word comes from the pack.
 *
 * Usage:
 *   node scripts/evidence-excerpts.mjs DENOM_068 [--out <dir>] [--pack <file>] [--json]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const QID_RE = /\b[A-Z]{2,4}_\d{2}\b/g;
const URL_RE = /https?:\/\/[^\s<>)\]"'|]+/g;
const STOP = new Set([
  'The', 'This', 'That', 'These', 'Those', 'Church', 'God', 'Christian', 'Christ', 'Lord', 'Holy', 'Bible', 'Scripture',
  'Testament', 'New', 'Old', 'Also', 'Note', 'See', 'And', 'For', 'With', 'From', 'Official', 'English', 'Text', 'Translation',
  'Online', 'Statement', 'Question', 'Answer', 'Evidence', 'Strength', 'Primary', 'Secondary', 'Retrieved',
]);

function headings(lines) {
  const sections = {};
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^##\s+(\d)\.\s/);
    if (m) { cur = m[1]; sections[cur] = []; continue; }
    if (cur) sections[cur].push(line);
  }
  return sections;
}

/** Split a markdown table row on unescaped pipes. */
function rowCells(line) {
  return line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
}

function firstUrl(s) {
  URL_RE.lastIndex = 0;
  const m = s.match(URL_RE);
  return m ? m[0] : null;
}

function clean(s) {
  return String(s ?? '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
}

const STRENGTH_RE = /Strength[^a-z]{0,6}(primary|strong[-_ ]?secondary|secondary|contested|inferred)/i;
const BACKTICK_STRENGTH_RE = /`(primary|strong_secondary|secondary|contested|inferred)`/;

/** Compact one §2 source line: label · title · URL · strength. */
function sourceEntry(rawLine) {
  const line = rawLine.trim();
  if (!/https?:\/\//.test(line)) return null;
  const urls = [...new Set((line.match(URL_RE) ?? []).map((u) => u.replace(/[.,;>]+$/, '')))];
  const sm = line.match(STRENGTH_RE) ?? line.match(BACKTICK_STRENGTH_RE);
  const strength = sm ? sm[1].toLowerCase().replace(/[- ]/g, '_') : '';
  let label = '';
  let title = '';
  if (line.startsWith('|')) {
    const cells = rowCells(line);
    label = (cells[0] ?? '').trim();
    title = clean(cells[1] ?? '').slice(0, 120);
  } else {
    const beforeUrl = clean(line.replace(/^[-*\d.\s]+/, '').split(/https?:|URL:/i)[0]).replace(/[.,;:\s]+$/, '');
    title = beforeUrl.slice(0, 160);
  }
  return { raw: line, label, title, urls, strength };
}

/** Title words (generic) and acronyms (short, all-caps) that can identify a source. */
function titleTokens(entry) {
  const words = entry.title.replace(/\*/g, ' ').match(/[A-Za-z0-9]+/g) ?? [];
  const acronyms = new Set();
  if (entry.label && /^[A-Z]{1,8}\d*$/.test(entry.label)) acronyms.add(entry.label);
  for (const m of entry.title.matchAll(/\(([A-Z]{2,8})\)/g)) acronyms.add(m[1]);
  const generic = words
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !STOP.has(w) && /^[A-Z]/.test(w) && !/^[A-Z0-9]{2,}$/.test(w))
    .slice(0, 12);
  return { acronyms: [...acronyms], generic };
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsToken(text, tok) {
  const re = new RegExp(`(?<![A-Za-z0-9])${escapeRe(tok)}(?![A-Za-z0-9])`);
  return re.test(text);
}

function qidsIn(text) {
  const found = new Set();
  for (const m of text.match(/[A-Z]{2,4}_\d{2}/g) ?? []) found.add(m);
  return found;
}

/**
 * Parse a researched evidence pack into per-question excerpts.
 * @param {string} markdown
 * @returns {{title:string, questions:Array<{qid:string,question:string,labels:string,answer:string,evidence:string,cautions:string[],sources:string[],markdown:string}>, globalCautions:string[]}}
 */
export function buildEvidenceExcerpts(markdown) {
  const lines = markdown.split('\n');
  const title = (lines.find((l) => l.startsWith('# ')) ?? '# Evidence pack').replace(/^#\s*/, '').trim();
  const sec = headings(lines);
  const s2 = sec['2'] ?? [];
  const s3 = sec['3'] ?? [];
  const s4 = sec['4'] ?? [];

  const entries = s2.map(sourceEntry).filter(Boolean).map((e) => ({ ...e, ...titleTokens(e) }));
  // A word that shows up in many source titles ("Catholic", "Council") does not identify a source.
  const df = new Map();
  for (const e of entries) for (const w of new Set(e.generic)) df.set(w, (df.get(w) ?? 0) + 1);
  const maxDf = Math.max(2, Math.ceil(entries.length * 0.3));
  for (const e of entries) e.generic = e.generic.filter((w) => (df.get(w) ?? 0) <= maxDf);
  const indexLine = (e) => `- ${e.title}${e.urls.length ? ` — ${e.urls.join(' ; ')}` : ''}${e.strength ? ` [${e.strength}]` : ''}`;
  const matchesSource = (e, text) =>
    (e.label && containsToken(text, e.label))
    || e.urls.some((u) => text.includes(u))
    || e.acronyms.some((a) => containsToken(text, a))
    || e.generic.some((w) => containsToken(text, w));

  // §4: one caution unit per bullet/paragraph line; lines that name no question are global.
  const cautionUnits = [];
  for (const raw of s4) {
    const t = raw.trim().replace(/^[-*]\s+/, '');
    if (!t || t.startsWith('##')) continue;
    const ids = qidsIn(t);
    cautionUnits.push({ text: t, ids });
  }
  const globalCautions = cautionUnits.filter((u) => u.ids.size === 0).map((u) => u.text);

  const questions = [];
  for (const line of s3) {
    if (!/^\|\s*[A-Z]{2,4}_\d{2}\s*\|/.test(line)) continue;
    const cells = rowCells(line);
    if (cells.length < 5) continue;
    const [qid, question, labels, answer, evidence] = cells;
    const own = cautionUnits.filter((u) => u.ids.has(qid));
    const text = `${evidence}\n${own.map((u) => u.text).join('\n')}`;
    const matched = entries.filter((e) => matchesSource(e, text));
    const cautions = own.map((u) => u.text);
    const md = [
      `# Evidence excerpt — ${title.replace(/^Evidence pack —\s*/, '')} · ${qid}`,
      '',
      `**Question:** ${question}`,
      '',
      `**Current certainty / tolerance:** ${labels}`,
      '',
      `**Current answer:** ${answer}`,
      '',
      '**Evidence (pack ledger row, verbatim):**',
      '',
      evidence,
      '',
      matched.length
        ? '**Pack sources referenced (compact):**\n\n' + matched.map(indexLine).join('\n')
        : entries.length
          ? '**Pack sources referenced:** none matched automatically — the compact list of every §2 source (with URLs) is in `_sources.md` next to this file.'
          : '**Pack sources referenced:** none listed in §2 of this pack (citations are inline in the evidence cell).',
      '',
      cautions.length ? '**Cautions mentioning this question:**\n\n' + cautions.map((c) => `- ${c}`).join('\n') + '\n' : '**Cautions mentioning this question:** none.\n',
    ].join('\n');
    questions.push({ qid, question, labels, answer, evidence, cautions, sources: matched.map(indexLine), markdown: md });
  }

  // Global cautions are shown once, in a shared file the excerpts point to.
  const shared = globalCautions.length
    ? `# Evidence cautions (all questions) — ${title.replace(/^Evidence pack —\s*/, '')}\n\n${globalCautions.map((c) => `- ${c}`).join('\n')}\n`
    : '';
  const sources = entries.length
    ? `# Evidence sources (compact) — ${title.replace(/^Evidence pack —\s*/, '')}\n\nAll ${entries.length} §2 sources as title — URL [strength]. The full descriptions stay in the evidence pack.\n\n${entries.map(indexLine).join('\n')}\n`
    : '';

  return { title, questions, globalCautions, shared, sources, sourceCount: entries.length };
}

/** Write one excerpt per question plus an index and optional shared cautions file. */
export function writeEvidenceExcerpts(markdown, outDir) {
  const parsed = buildEvidenceExcerpts(markdown);
  mkdirSync(outDir, { recursive: true });
  let bytes = 0;
  const index = ['| Question | Excerpt bytes | Caution lines | Matched sources | Status flag |', '|---|---|---|---|---|'];
  for (const q of parsed.questions) {
    writeFileSync(join(outDir, `${q.qid}.md`), q.markdown, 'utf8');
    bytes += q.markdown.length;
    const todo = /TODO|unverified/i.test(q.evidence) ? '**unverified/TODO in ledger**' : '';
    index.push(`| ${q.qid} | ${q.markdown.length} | ${q.cautions.length} | ${q.sources.length} | ${todo} |`);
  }
  if (parsed.shared) writeFileSync(join(outDir, '_shared-cautions.md'), parsed.shared, 'utf8');
  if (parsed.sources) writeFileSync(join(outDir, '_sources.md'), parsed.sources, 'utf8');
  writeFileSync(join(outDir, '_index.md'), `# Evidence excerpts — ${parsed.title.replace(/^Evidence pack —\s*/, '')}\n\nOne file per question: ledger row, only the cautions naming that question, and the §2 sources it points at.\n\n${index.join('\n')}\n`, 'utf8');
  return { dir: outDir, files: parsed.questions.length, bytes, totalMarkdownBytes: markdown.length, questions: parsed.questions, sharedBytes: parsed.shared.length, sourcesBytes: parsed.sources.length };
}

function main(argv) {
  let id = null;
  let out = null;
  let pack = null;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--out') out = resolve(argv[++i] ?? '');
    else if (a === '--pack') pack = resolve(argv[++i] ?? '');
    else if (a === '--json') json = true;
    else if (!a.startsWith('--')) id = a;
  }
  if (!id) {
    console.error('Usage: node scripts/evidence-excerpts.mjs <DENOM_ID> [--pack <file>] [--out <dir>] [--json]');
    return 1;
  }
  const packPath = pack ?? join(ROOT, 'docs/evidence-packs', `${id}.md`);
  if (!existsSync(packPath)) {
    console.error(`Evidence pack not found: ${packPath}`);
    return 1;
  }
  const outDir = out ?? join(ROOT, '.theocompass/authoring/evidence', id);
  const r = writeEvidenceExcerpts(readFileSync(packPath, 'utf8'), outDir);
  if (json) {
    console.log(JSON.stringify({ id, dir: r.dir, files: r.files, excerptBytes: r.bytes, packBytes: r.totalMarkdownBytes, avgExcerptBytes: Math.round(r.bytes / Math.max(1, r.files)), sharedBytes: r.sharedBytes, sourcesBytes: r.sourcesBytes }, null, 2));
  } else {
    console.log(`${id}: ${r.files} excerpts → ${r.dir} (total ${r.bytes} bytes vs pack ${r.totalMarkdownBytes} bytes)`);
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
