import { clip } from './authoring-script-common.mjs';
import { loadReviewData } from './review-batch-data.mjs';
const INSTRUCTIONS = [
  '# Task: RIGOROUS POST-GENERATION REVIEW of applied quick answers (one pass, no tools)',
  'You are the reviewer. Do NOT call tools or browse. Use ONLY this prompt (question bank, current answers, evidence pack catalogue) and your own historical/theological knowledge. Reply with ONE valid JSON object; a script validates it and saves it.',
  '',
  '## Six independent checks — apply ALL six to EVERY row',
  'F factual — Is the selected option the single most probable view of this body, given the evidence and its historical/theological context? Flag F if another option is clearly more probable, the answer contradicts the evidence, or a stance was chosen where it does not follow.',
  'S split — Is the option set right? Flag S if the body genuinely holds another option as well (add it), if two selected options are incompatible/opposed (remove one), or if a split selection is not actually warranted. Do not split on speculation; the default is one option.',
  'Z silence — Is silence vs. stance right? Flag Z if a stance row should be silence, or a silence should be a stance. Silence is NOT neutral or unknown: it is allowed only when the question applies to the body and the body holds the matter in tension without correction (Not Sure + Discerning) or rejects the premise outright (Certain + Opposed). An unknown answer is a probable low-certainty stance, not silence.',
  'C certainty — N Not Sure, L Leaning, P Pretty Sure, C Certain. Judge certainty independently of source strength: any certainty (including C) can be right for a sourced or inferred row when the evidence and context warrant it; a solid contextual inference or thin evidence is a judgement call, not a mechanical cap. Never lower certainty merely because sources are inferred or secondary. Evidence quality is its own axis.',
  'I importance (tolerance) — S Salvation issue, O Opposed, D Discerning, H Charitable, E Extremely Accepting. This is independent of certainty: judge how essential this stance is to the identity and boundaries of this body (S = no other option valid/salvific; O = other options invalid for fellowship; D = a few options valid; H = most options valid; E = all options valid/personal preference).',
  'R source/inference — Is the cited source (or inference) the best evidence case for THIS question and answer? Flag R if another source in this pack is clearly better, a relevant real source should replace an inference (a real primary source available for the question always beats inference), the inference basis is weak/generic/wrong, or a citation does not support the answer.',
  '',
  '## Absent rows — incomplete legacy data, never silence',
  '`- QID -> MISSING ANSWER ROW` means no answer record is stored for that in-scope question (the earlier workflow omitted apathetic silence rows instead of storing them). Absence is neither a stance nor a silence. Judge the question on the evidence and EDIT the absent row (fill it with the answer you judge most probable): flags must be "FSZCIR" (nothing applied, so no check passes), "descriptions" must be null, and fix must carry a complete answer: opts (option ids, or [] for a genuine silence), certainty, tolerance, sources and why. A filled stance also needs the audit element below; a filled silence uses null. Never leave an absent row absent.',
  'A silence proposed for an absent row must still cite at least one source that explains why the body is silent (e.g. an inference or a written source for the tension/premise rejection).',
  '',
  '## Permitted counts as held; tolerated does not',
  'A view can be permitted/approved (fully orthodox and safe to hold) or tolerated (borderline, defective, or only temporarily allowed to avoid greater harm). For this dataset, permitted views are treated the same way as held views: include them in opts. Tolerated views are not considered held: do not include them in opts; the row\'s tolerance field records how far the body accepts other options. A denomination that holds or permits several views at once gets several opts (a split) and evidence each one.',
  '',
  '## Option dispositions and authority notes — required for EVERY answered row',
  'A single-option answer is not complete merely because one option is defensible. Try to exclude every other option, and record the disposition of every option of the question in the audit element. This is how a permitted or tolerated alternative is distinguished from a held view.',
  'audit = {"dispositions": {OPTION_ID: {"status": "held|permitted|tolerated|excluded|not_plausible", "reason": "short specific reason", "source": "S1|inferred|precise citation"}}, "basis": {SELECTED_OPTION_ID: "short authority note"}}.',
  '- status held — the body itself holds/teaches it; it is in opts.',
  '- status permitted — fully orthodox and safe to hold (e.g. an approved school or allowed opinion); treated the same as held, so it is in opts.',
  '- status tolerated — borderline, defective, or only temporarily allowed to avoid greater harm; NOT considered held, so it is not in opts.',
  '- status excluded — the body rejects or disallows it. status not_plausible — clearly not a serious reading of the question or this body.',
  '- dispositions must cover EVERY option id of that question. The options with status held OR permitted must equal final opts exactly; tolerated/excluded/not_plausible must not appear in opts. permitted/tolerated/excluded require a non-empty source (a catalogue S id, "inferred", or a precise citation) and a reason; held/not_plausible require a reason (source optional).',
  '- basis must give a short authority note for every selected option (held or permitted), e.g. de fide, defined dogma, confessional standard, received consensus; this preserves the difference between a defined core and an approved school.',
  '- Sibling/rite precedents shown for a row list other denominations in the same family that select several options for that question (splits). If a sibling splits a question or includes an option you exclude, explicitly disposition that option; a permitted/tolerated alternative is never selected just to mimic a sibling.',
  '- If a single-option row has Discerning or Charitable tolerance and its written sources are only one document or one side of a dispute, check the other permitted/tolerated schools before approving it; reconsider the certainty, tolerance or answer if the alternative cannot be excluded.',
  '',
  '## Source descriptions — required for EVERY source on EVERY row',
  'Each source needs a specific 15–25 word description:',
  '- Written source: state what THIS source says about THIS question/answer (its citation content), not just a title or URL. Never invent a quotation or an unsupported detail.',
  '- Inferred source: give the rationale for this inference — the body\'s known belief/practice and why it implies this stance. It must be specific to this row; never use boilerplate such as "no attestation", "silence inferred", "general context" or one continuous sentence reused for every row.',
  '- If the current source list is kept (R not flagged): "descriptions" is an array aligned with the sources shown for the row, same order. Use "=" to keep an already-valid existing description; otherwise write 15–25 words.',
  '- If R is flagged and you provide fix.sources: set "descriptions" to null and put [sid, "15–25 word description"] for EVERY new source in fix.sources.',
  '',
  '## Output format',
  'Reply ONLY one JSON object, no markdown fences, no commentary:',
  '{"DENOM_016":[["GOD_01","......",["desc for source 1"],null,{"dispositions":{"OPT_A01":{"status":"held","reason":"The body teaches this."},"OPT_A02":{"status":"permitted","reason":"An approved school, not its own teaching.","source":"S1"}},"basis":{"OPT_A01":"De fide."}}],["SCR_02","...C..",["desc for inferred source"],{"certainty":"P"},{"dispositions":{"OPT_B01":{"status":"held","reason":"The body teaches this."},"OPT_B02":{"status":"tolerated","reason":"Borderline allowance, not held.","source":"S2"}},"basis":{"OPT_B01":"Standard teaching."}}],["CHR_19","....R.",null,{"sources":[["S1","15-25 word description"]]},{"dispositions":{"OPT_C01":{"status":"held","reason":"The body teaches this."},"OPT_C02":{"status":"excluded","reason":"The body rejects this.","source":"S1"}},"basis":{"OPT_C01":"Confessional standard."}}]]}',
  'Rows are 5 elements: [QID, flags, descriptions, fix, audit] in the SAME order as listed, every QID exactly once. fix and audit may be null only where allowed: fix is null when no check is flagged; audit is null for a silence row, otherwise it is required.',
  '- flags: exactly 6 characters in order F S Z C I R; "." passes, the uppercase letter flags that check (e.g. "...C.." only certainty fails; "..Z..." should be silence).',
  '- fix (required whenever any flag is not "."): object with ONLY the needed keys: opts (array of option ids, [] means silence), certainty (N|L|P|C), tolerance (S|O|D|H|E), why (<= 18 words rationale for the correction; required when opts or sources change), sources (non-empty array of [sid, "15–25 word description"]; sid = a source id in that denomination\'s catalogue, or "inferred" — an explicit silence still needs at least one source explaining it).',
  '- Every non-dot flag needs its correction: F/S/Z => opts; C => certainty; I => tolerance; R => sources. If changing opts makes the current certainty/tolerance illegal, include the corrected certainty/tolerance too.',
  '- A passing row has no fix (use null). Never add a fix for a row with all six dots.',
].join('\n');
export function buildReviewPrompt(ids, scope, data = loadReviewData(ids, scope)) {
  const { questions, denominations } = data;
  const parts = [INSTRUCTIONS, '', '## Question bank (shared by every denomination)', ''];
  for (const q of questions) {
    const bank = q.options.map((o) => `${o.id}=${clip(o.answer_text, 130)}`).join(' | ');
    parts.push(`${q.id}: ${q.text}`, `  options: ${bank}`);
  }
  parts.push('', '## Current data and evidence packs to review', '');
  for (const id of ids) {
    const d = denominations[id];
    const pack = d.pack;
    parts.push(`### ${id} — ${d.name}`);
    parts.push(`Family: ${d.family} | Founded: ${d.founded_year} | Region: ${d.region_origin}`);
    parts.push(`Description: ${clip(d.description, 420)}`);
    parts.push('', '**Source catalogue:**', '');
    for (const s of pack.catalogue.values()) {
      parts.push(`- ${s.id} [${s.strength}] ${s.citation} — ${clip(s.authoritativeFor, 220)}`);
    }
    parts.push('', '**Rows to review (current applied answer -> certainty/tolerance -> sources -> why):**', '');
    for (const r of d.rows) {
      const precedents = d.siblings?.get?.(r.qid) ?? d.siblings?.[r.qid] ?? [];
      const precedentLine = precedents.length > 0
        ? `    sibling/rite precedents in ${d.family}: ${precedents.map((p) => `${p.id}=${p.opts.join('+')}`).join('; ')}`
        : '';
      if (r.missing) {
        parts.push(`- ${r.qid} -> MISSING ANSWER ROW (absent from data, NOT silence) | edit/fill it: flags "FSZCIR", descriptions null, complete fix (opts, certainty, tolerance, sources, why)`);
        if (precedentLine) parts.push(precedentLine);
        continue;
      }
      const optText = r.opts.length === 0 ? 'SILENCE' : r.opts.join('+');
      const sec = `${r.opts.length === 0 ? 'Z' : 'A'}:${r.certainty[0] ?? '?'}/${r.tolerance[0] ?? '?'}`;
      const srcText = r.sources.length === 0
        ? 'no-source'
        : r.sources
            .map((s) => {
              const desc = s.description ? `desc="${clip(s.description, 150)}"` : 'desc=NONE';
              return s.is_inferred ? `INF(${desc})` : `${s.sid}(${desc})`;
            })
            .join('; ');
      const why = r.rationale ? clip(r.rationale, 150) : '';
      const basis = r.sources.some((s) => s.is_inferred) && r.sources[0]?.citation_text
        ? `; basis="${clip(r.sources[0].citation_text, 150)}"`
        : '';
      parts.push(`- ${r.qid} -> ${optText} | ${sec} | ${srcText}${basis}${why ? ` | why="${why}"` : ''}`);
      if (precedentLine) parts.push(precedentLine);
    }
    parts.push('');
  }
  parts.push('Return the JSON object for all listed denominations now: every QID exactly once (MISSING ANSWER ROW entries included and filled by editing), every source described in 15–25 words.');
  return parts.join('\n');
}
