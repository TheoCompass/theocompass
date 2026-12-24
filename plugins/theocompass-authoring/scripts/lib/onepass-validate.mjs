import { words } from './authoring-script-common.mjs';
import { CERT, TOL } from './onepass-db.mjs';
export function validateReply(reply, ids, targets, questionsById, scope, packs = {}) {
  const errors = [];
  const parsed = {};
  for (const id of ids) {
    const rows = reply[id];
    const pack = packs[id];
    if (!pack || pack.errors?.length) {
      errors.push(`${id}: valid structured evidence pack (§2–§3) is required (${(pack?.errors ?? ['missing pack']).join('; ')})`);
      continue;
    }
    if (!Array.isArray(rows)) { errors.push(`${id}: missing rows array`); continue; }
    const want = new Set(targets[id]);
    const got = new Set();
    const normalized = [];
    for (const [i, raw] of rows.entries()) {
      const where = `${id}[${i}]`;
      if (!Array.isArray(raw) || (raw.length !== 5 && raw.length !== 6)) {
        errors.push(`${where}: expected [QID,c,t,[opts],why] or legacy [QID,c,t,[opts],why,basis]`);
        continue;
      }
      const [qid, c, t, opts, why] = raw;
      if (!want.has(qid)) { errors.push(`${where}: ${qid} is not a target question`); continue; }
      if (got.has(qid)) { errors.push(`${where}: duplicate ${qid}`); continue; }
      got.add(qid);
      const q = questionsById.get(qid);
      if (!(c in CERT)) errors.push(`${where} ${qid}: bad certainty code ${JSON.stringify(c)}`);
      if (!(t in TOL)) errors.push(`${where} ${qid}: bad tolerance code ${JSON.stringify(t)}`);
      if (!Array.isArray(opts)) { errors.push(`${where} ${qid}: opts must be an array`); continue; }
      const valid = new Set(q.options.map((o) => o.id));
      for (const o of opts) if (!valid.has(o)) errors.push(`${where} ${qid}: unknown option ${JSON.stringify(o)}`);
      const lr = pack.ledger.get(qid);
      if (!lr) { errors.push(`${where} ${qid}: no §3 ledger row in the evidence pack`); continue; }
      let w = String(why ?? '').trim();
      if (w === '') errors.push(`${where} ${qid}: why is required`);
      if (words(w) > 50) errors.push(`${where} ${qid}: why is ${words(w)} words (max 50)`);
      let sourceRefs = [];
      const basisRaw = raw.length === 6 ? raw[5] : lr.sources.length > 0 ? '—' : lr.inference;
      const bRaw = String(basisRaw ?? '').trim();
      const b = bRaw === '—' || bRaw === '–' || bRaw === '-' ? '' : bRaw;
      if (lr.sources.length > 0) {
        sourceRefs = lr.sources.map((sid) => {
          const s = pack.catalogue.get(sid);
          return { id: sid, citation: s.citation, url: s.url, strength: s.strength };
        });
        if (b !== '') {
          errors.push(`${where} ${qid}: row is SOURCED from the evidence pack (${lr.sources.join(', ')}), so basis must be "—"; it must not carry an inference explanation`);
        }
      } else {
        if (b === '') errors.push(`${where} ${qid}: inferred row (Sources —) requires basis copied from the pack's Inference / basis cell`);
        if (words(b) > 25) errors.push(`${where} ${qid}: basis/explanation is ${words(b)} words (max 25)`);
        if (words(b) < 10) errors.push(`${where} ${qid}: basis/explanation is ${words(b)} words — write a specific 10-25 word explanation of WHY this stance is inferred`);
        if (/^https?:\/\//i.test(b)) errors.push(`${where} ${qid}: basis must be an explanation, not a URL`);
        if (/\bno attestation\b|\bsilence inferred\b|\binferred from (?:the )?context\b|\bgeneral context\b/i.test(b)) {
          errors.push(`${where} ${qid}: explanation is generic/forbidden ("no attestation", "silence inferred" or "inferred from context"); state the specific belief/practice and why it implies this stance`);
        }
        if (b && lr.inference && b.replace(/\s+/g, ' ') !== lr.inference.replace(/\s+/g, ' ')) {
          errors.push(`${where} ${qid}: basis must match the pack's Inference / basis cell verbatim (the pack is the single source of truth)`);
        }
      }
      const silent = opts.length === 0;
      if (silent) {
        const pair = CERT[c] + '+' + TOL[t];
        if (pair !== 'Not Sure+Discerning' && pair !== 'Certain+Opposed') {
          errors.push(`${where} ${qid}: empty opts requires a silence pair (N+D apathetic or C+O hostile), got ${pair}`);
        }
        if (pair === 'Certain+Opposed' && !sourceRefs.some((s) => s.strength === 'primary' || s.strength === 'strong_secondary')) {
          errors.push(`${where} ${qid}: hostile silence (C+O) requires a primary or strong_secondary source assigned by the pack`);
        }
      } else {
        if (CERT[c] === 'Certain') {
          if (sourceRefs.length === 0) {
            errors.push(`${where} ${qid}: an inferred row (Sources —) cannot be Certain (got Certain) — use c=P (Pretty Sure), c=L (Leaning) or c=N (Not Sure)`);
          } else if (!sourceRefs.some((s) => s.strength === 'primary' || s.strength === 'strong_secondary')) {
            errors.push(`${where} ${qid}: Certain requires a primary or strong_secondary source; the pack assigned only ${sourceRefs.map((s) => s.strength).join(', ')} — use c=P or lower`);
          }
        }
      }
      normalized.push({ qid, c: CERT[c], t: TOL[t], opts: opts.map(String), why: w, basis: b, sourceRefs, inference: sourceRefs.length === 0 });
    }
    for (const qid of want) if (!got.has(qid)) errors.push(`${id}: missing target ${qid}`);
    parsed[id] = normalized;
  }
  return { ok: errors.length === 0, errors, parsed };
}
