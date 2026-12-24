import { clip } from './authoring-script-common.mjs';
import { openDb, scopeQuestions, resolveTargets, parsePack } from './onepass-db.mjs';
const TOL_GLOSS =
  't (tolerance) = how valid the body considers other answers: S=Salvation issue (no other option valid; required for the Christian faith); O=Opposed (no other option valid for fellowship; some alternatives still Christian); D=Discerning (one or a few other options valid, requiring discernment); H=Charitable (most other options valid, faithful in-house debate); E=Extremely Accepting (all options valid; purely personal preference).';
const INSTRUCTIONS = [
  '# Task: author one MINISTRY PROFILE quick batch (one-pass, no tools)',
  'You are the drafter. Do NOT call any tool or browse. Use ONLY this prompt (question bank + evidence packs) and your own historical/theological reasoning. Reply with ONE JSON object; a script validates and saves it. The script supplies the inferred basis from the pack automatically.',
  '',
  '## Binding rules',
  '- Every listed QID exactly once. Choose option ids ONLY from that question\'s option list. Usually one option; several only when the body genuinely holds both (two opposing options is almost always wrong).',
  '- The evidence pack fixes provenance; you cannot change it. Row lists Sources (e.g. S1, S3) => SOURCED: base the answer on those cited sources; never label it inferred. Row has Sources — => INFERRED: choose the most probable stance supported by the pack\'s Inference basis and the denomination context.',
  '- NEVER invent sources, URLs, titles or quotes. Never attach an inference basis to a sourced row; never attach a real source to an inferred row.',
  '- EVIDENCE FIRST: a primary source is preferred. When the pack assigns a real source, the answer is sourced and must follow that source\'s sense — never turn a sourced row into silence or inference.',
  '- NEVER TREAT AN ANSWER AS NEUTRAL. Silence is not a neutral midpoint; it scores 50, far from pole positions and near centrist bodies. A probable stance is ALWAYS better than silence. If the body probably holds a stance, choose the best option and rate certainty by how strongly the context supports it.',
  '- Silence and inference are TWO DIFFERENT THINGS. An inferred stance selects an option; it is never written as silence and never labelled "silence inferred". Silence is allowed ONLY when the most probable stance is genuinely silence: (a) apathetic — the question does not apply to this body: c=N, t=D, opts []; or (b) hostile — the body rejects the question\'s premise: c=C, t=O, opts []. Silence must be argued (WHY it is, or why the question does not apply); "sources do not mention it" is NEVER a reason for silence. Hostile silence (C+O) needs a citable explanation (a written source or a specific inferred basis), not a particular source class.',
  '- Certainty: c=N (Not Sure), L (Leaning), P (Pretty Sure), C (Certain). Certainty is how firmly the body holds the answer and is independent of source strength: rate it on its own from the evidence and context. An inferred row may be N, L, P or C when the contextual case is that strong; a sourced row may also be N, L, P or C regardless of source class. Never lower certainty just because evidence is inferred or secondary, and never raise it just because a source is primary. Record provenance separately (the pack fixes it).',
  '- ' + TOL_GLOSS,
  '- IMPORTANCE (TOLERANCE) IS INDEPENDENT OF CERTAINTY, INCLUDING FOR INFERENCES. An inferred answer\'s tolerance t still ranges across E (non-essential, all options valid) ↔ H ↔ D ↔ O ↔ S (core dogma, no other option valid) according to how essential the stance is to this body; never default inferred rows to D or another single tier.',
  '- Output one row per QID as a 5-element array: [QID, c, t, [option ids], why]',
  '   why = rationale, <= 18 words: what the body holds/rejects and why that option is the probable stance (or why silence). No invented quotes or URLs.',
  '- Reply with ONLY one JSON object (no markdown fences, no commentary): {"DENOM_XXX":[["QID","P","D",["OPT_ID"],"why"], ...], ...}',
].join('\n');
export function buildPrompt(ids, scope, mode = 'rework') {
  const db = openDb();
  const questions = scopeQuestions(db, scope);
  const qById = new Map(questions.map((q) => [q.id, q]));
  const targets = {};
  for (const id of ids) targets[id] = resolveTargets(db, id, scope, mode, questions, (qid) => qById.has(qid));
  const needed = new Set();
  for (const id of ids) for (const q of targets[id]) needed.add(q);
  if (needed.size === 0) throw new Error('no target rows: nothing to author for ' + ids.join(', ') + ' / ' + mode);
  const packs = {};
  for (const id of ids) {
    const pack = parsePack(id);
    if (!pack) throw new Error(`evidence pack missing: docs/evidence-packs/${id}.md is the single source of truth`);
    if (pack.parsed.errors.length > 0) {
      throw new Error(`evidence pack ${id} is not valid (§2–§3 structured tables): ${pack.parsed.errors.join('; ')}`);
    }
    for (const qid of targets[id]) {
      if (!pack.parsed.ledger.has(qid)) throw new Error(`evidence pack ${id} has no §3 ledger row for target ${qid}`);
    }
    packs[id] = pack;
  }
  const parts = [INSTRUCTIONS, '', '## Question bank (shared by every denomination)', ''];
  for (const q of questions) {
    if (!needed.has(q.id)) continue;
    const bank = q.options.map((o) => `${o.id}=${clip(o.answer_text, 110)}`).join(' | ');
    parts.push(`${q.id}: ${q.text}`, `  options: ${bank}`);
  }
  parts.push('', '## Denominations and their evidence packs', '');
  for (const id of ids) {
    const d = db.prepare('select id, name, family, founded_year, region_origin, description, is_active from denominations where id = ?').get(id);
    if (!d) throw new Error('unknown denomination ' + id);
    const pack = packs[id];
    parts.push(`### ${id} — ${d.name}`);
    parts.push(`Family: ${d.family} | Founded: ${d.founded_year} | Region: ${d.region_origin} | Active: ${d.is_active ? 'yes' : 'no'}`);
    parts.push(`Description: ${clip(d.description, 480)}`);
    if (pack.status) parts.push(`Researcher status: ${pack.status}`);
    parts.push('', '**Source catalogue:**', '');
    for (const line of pack.sources) parts.push(`- ${line}`);
    parts.push('', '**Rows to author:**', '');
    const rows = targets[id];
    for (const qid of rows) {
      const lr = pack.parsed.ledger.get(qid);
      if (lr.sources.length > 0) {
        parts.push(`- ${qid} — SOURCED; use Sources: ${lr.sources.join(', ')}; answer must follow these cited sources.`);
      } else {
        parts.push(`- ${qid} — INFERRED; basis: ${lr.inference}`);
      }
    }
    parts.push('');
  }
  parts.push('Return the JSON object for all ' + ids.length + ' denomination(s) now. Every QID listed above exactly once.');
  return parts.join('\n');
}
