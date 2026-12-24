import { words } from './authoring-script-common.mjs';
import {
  CERT, TOL, REVIEW_FLAGS, OPTION_DISPOSITION_STATUSES, FLAG_NAMES, isValidDescription,
} from './review-batch-data.mjs';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function parseSummaryRow(r) {
  return {
    qid: r.qid, missing: r.missing, certainty: r.certainty, tolerance: r.tolerance,
    opts: [...r.opts], answer_text: r.answer_text, sources: r.sources.map((s) => ({ ...s })), rationale: r.rationale,
  };
}
function optionText(question, opts) {
  return question.options.filter((o) => opts.includes(o.id)).map((o) => o.answer_text).join(', ');
}
export function validateAudit(audit, { where, qid, question, finalOpts, pack, errors }) {
  const label = `${where} ${qid}`;
  if (finalOpts.length === 0) {
    if (audit !== null) errors.push(`${label}: a silence row must have audit null`);
    return null;
  }
  if (audit === null || audit === undefined) {
    errors.push(`${label}: audit is required for an answered row (5th element with dispositions and basis)`);
    return null;
  }
  if (!isObj(audit)) {
    errors.push(`${label}: audit must be an object with dispositions and basis`);
    return null;
  }
  for (const k of Object.keys(audit)) if (k !== 'dispositions' && k !== 'basis') errors.push(`${label}: unknown audit key ${JSON.stringify(k)}`);
  const allowedStatuses = new Set(OPTION_DISPOSITION_STATUSES);
  const optionIds = question.options.map((o) => o.id);
  const { dispositions, basis } = audit;
  if (!isObj(dispositions)) errors.push(`${label}: audit.dispositions must be an object keyed by every option id`);
  if (!isObj(basis)) errors.push(`${label}: audit.basis must be an object keyed by every selected option id`);
  const disps = isObj(dispositions) ? dispositions : {};
  const notes = isObj(basis) ? basis : {};
  for (const oid of optionIds) if (!(oid in disps)) errors.push(`${label}: audit.dispositions missing option ${oid}`);
  for (const oid of Object.keys(disps)) if (!optionIds.includes(oid)) errors.push(`${label}: audit.dispositions has unknown option ${JSON.stringify(oid)}`);
  const selected = [];
  for (const oid of optionIds) {
    if (!(oid in disps)) continue;
    const entry = disps[oid];
    if (!isObj(entry)) {
      errors.push(`${label}: audit.dispositions.${oid} must be an object {status, reason, source?}`);
      continue;
    }
    for (const k of Object.keys(entry)) if (!['status', 'reason', 'source'].includes(k)) errors.push(`${label}: audit.dispositions.${oid} has unknown key ${JSON.stringify(k)}`);
    const status = entry.status;
    if (!allowedStatuses.has(status)) {
      errors.push(`${label}: audit.dispositions.${oid}.status must be ${OPTION_DISPOSITION_STATUSES.join('|')}, got ${JSON.stringify(status)}`);
    } else if (status === 'held' || status === 'permitted') selected.push(oid);
    const reason = String(entry.reason ?? '').trim();
    if (reason === '') errors.push(`${label}: audit.dispositions.${oid}.reason is required`);
    else if (words(reason) > 40) errors.push(`${label}: audit.dispositions.${oid}.reason is ${words(reason)} words (max 40)`);
    if (['permitted', 'tolerated', 'excluded'].includes(status)) {
      const source = String(entry.source ?? '').trim();
      if (source === '') errors.push(`${label}: audit.dispositions.${oid} (${status}) requires source (catalogue S id, "inferred", or precise citation)`);
      else if (/^S\d+$/.test(source) && !pack.catalogue.has(source)) errors.push(`${label}: audit.dispositions.${oid}.source ${source} is not in the pack catalogue`);
    } else if (entry.source !== undefined && entry.source !== null && String(entry.source).trim() === '') {
      errors.push(`${label}: audit.dispositions.${oid}.source must not be empty when present`);
    }
  }
  const selectedSet = new Set(selected), finalSet = new Set(finalOpts);
  for (const oid of finalSet) if (!selectedSet.has(oid)) errors.push(`${label}: opts contains ${oid} but its disposition is not held/permitted`);
  for (const oid of selectedSet) if (!finalSet.has(oid)) errors.push(`${label}: ${oid} is disposed held/permitted but is not in opts`);
  for (const oid of finalSet) if (!(oid in notes)) errors.push(`${label}: audit.basis missing authority note for selected option ${oid}`);
  for (const oid of Object.keys(notes)) if (!finalSet.has(oid)) errors.push(`${label}: audit.basis has unknown or unselected option ${JSON.stringify(oid)}`);
  for (const oid of finalSet) {
    if (!(oid in notes)) continue;
    const note = String(notes[oid] ?? '').trim();
    if (note === '') errors.push(`${label}: audit.basis.${oid} authority note is empty`);
    else if (words(note) > 30) errors.push(`${label}: audit.basis.${oid} is ${words(note)} words (max 30)`);
  }
  const normDisps = Object.fromEntries(Object.entries(disps).map(([oid, e]) => [oid, {
    status: e?.status, reason: String(e?.reason ?? '').trim(), ...(e && e.source !== undefined ? { source: String(e.source).trim() } : {}),
  }]));
  return { dispositions: normDisps, basis: Object.fromEntries(Object.entries(notes).map(([oid, note]) => [oid, String(note ?? '').trim()])) };
}
export function validateReviewReply(reply, ids, data) {
  const errors = [];
  const parsed = {};
  if (!isObj(reply)) return { ok: false, errors: ['reply must be one JSON object keyed by denomination id'], parsed: {} };
  const allowedFixKeys = new Set(['opts', 'certainty', 'tolerance', 'why', 'sources']);
  for (const id of ids) {
    const d = data.denominations[id], rows = reply[id];
    if (!Array.isArray(rows)) { errors.push(`${id}: missing rows array`); continue; }
    const want = new Map(d.rows.map((r) => [r.qid, r]));
    const got = new Set(), out = [];
    for (const [i, raw] of rows.entries()) {
      const where = `${id}[${i}]`;
      if (!Array.isArray(raw) || raw.length !== 5) {
        errors.push(`${where}: expected [QID, flags, descriptions, fix, audit] (5 elements; use null where allowed)`);
        continue;
      }
      const qid = raw[0];
      if (!want.has(qid)) { errors.push(`${where}: ${JSON.stringify(qid)} is not a row of ${id} ${d.scope ?? ''}`.trim()); continue; }
      if (got.has(qid)) { errors.push(`${where}: duplicate ${qid}`); continue; }
      got.add(qid);
      const current = want.get(qid), question = data.questions.find((q) => q.id === qid);
      const flags = raw[1], descriptions = raw[2], fixProvided = raw[3] !== null && raw[3] !== undefined;
      if (typeof flags !== 'string' || flags.length !== 6) {
        errors.push(`${where} ${qid}: flags must be exactly 6 characters (F S Z C I R), got ${JSON.stringify(flags)}`);
        continue;
      }
      const flagChars = [...flags];
      let flagError = false;
      for (const [fi, ch] of flagChars.entries()) {
        if (ch !== '.' && ch !== REVIEW_FLAGS[fi]) {
          errors.push(`${where} ${qid}: flag ${fi + 1} must be "${REVIEW_FLAGS[fi]}" or ".", got ${JSON.stringify(ch)}`);
          flagError = true;
        }
      }
      if (flagError) continue;
      if (current.missing && flags !== 'FSZCIR') {
        errors.push(`${where} ${qid}: absent answer row (nothing applied) requires flags "FSZCIR" and a complete fix that fills (edits) the absent row`);
        continue;
      }
      const failed = REVIEW_FLAGS.filter((ch) => flagChars[REVIEW_FLAGS.indexOf(ch)] === ch);
      const fix = fixProvided ? raw[3] : null;
      if (fix !== null && !isObj(fix)) { errors.push(`${where} ${qid}: fix must be an object or null`); continue; }
      if (failed.length === 0 && fix && Object.keys(fix).length > 0) {
        errors.push(`${where} ${qid}: a fix was provided but no check is flagged`);
        continue;
      }
      if (failed.length > 0 && (!fix || Object.keys(fix).length === 0)) {
        errors.push(`${where} ${qid}: flags ${failed.join('')} need a fix object`);
        continue;
      }
      let fixError = false;
      if (fix) {
        for (const k of Object.keys(fix)) {
          if (!allowedFixKeys.has(k)) { errors.push(`${where} ${qid}: unknown fix key ${JSON.stringify(k)}`); fixError = true; }
        }
        if (fixError) continue;
        const required = [
          [['F', 'S', 'Z'].some((f) => failed.includes(f)), 'opts', `${where} ${qid}: flagged ${failed.filter((f) => 'FSZ'.includes(f)).join('/')} requires fix.opts`],
          [failed.includes('C'), 'certainty', `${where} ${qid}: flagged C requires fix.certainty`],
          [failed.includes('I'), 'tolerance', `${where} ${qid}: flagged I requires fix.tolerance`],
          [failed.includes('R'), 'sources', `${where} ${qid}: flagged R requires fix.sources`],
        ];
        for (const [need, key, msg] of required) if (need && !(key in fix)) { errors.push(msg); fixError = true; }
        if (fixError) continue;
      }
      const final = parseSummaryRow(current), finalSources = [];
      let why = current.rationale, sourcesChanged = false;
      if (fix) {
        if ('opts' in fix) {
          if (!Array.isArray(fix.opts)) {
            errors.push(`${where} ${qid}: fix.opts must be an array of option ids ([] for silence)`);
            fixError = true;
          } else {
            const valid = new Set(question.options.map((o) => o.id)), seen = new Set();
            for (const o of fix.opts) {
              if (typeof o !== 'string' || !valid.has(o)) errors.push(`${where} ${qid}: fix.opts has unknown option ${JSON.stringify(o)}`);
              if (seen.has(o)) errors.push(`${where} ${qid}: fix.opts lists ${o} twice`);
              seen.add(o);
            }
            final.opts = fix.opts.map(String);
          }
        }
        if ('certainty' in fix) {
          if (!(fix.certainty in CERT)) errors.push(`${where} ${qid}: fix.certainty ${JSON.stringify(fix.certainty)} is not N|L|P|C`);
          else final.certainty = CERT[fix.certainty];
        }
        if ('tolerance' in fix) {
          if (!(fix.tolerance in TOL)) errors.push(`${where} ${qid}: fix.tolerance ${JSON.stringify(fix.tolerance)} is not S|O|D|H|E`);
          else final.tolerance = TOL[fix.tolerance];
        }
        if ('why' in fix) {
          const w = String(fix.why ?? '').trim();
          if (w === '') errors.push(`${where} ${qid}: fix.why is empty`);
          else if (words(w) > 25) errors.push(`${where} ${qid}: fix.why is ${words(w)} words (max 25)`);
          else why = w;
        }
        if (fixError) continue;
        if (('opts' in fix || 'sources' in fix) && (!('why' in fix) || String(fix.why ?? '').trim() === '')) {
          errors.push(`${where} ${qid}: changing opts or sources requires fix.why (<= 18 words)`);
          fixError = true;
        }
      }
      if (fix && 'sources' in fix) {
        sourcesChanged = true;
        if (!Array.isArray(fix.sources)) {
          errors.push(`${where} ${qid}: fix.sources must be an array of [sid, description]`);
          fixError = true;
        } else {
          const seen = new Set();
          for (const entry of fix.sources) {
            if (!Array.isArray(entry) || entry.length !== 2) {
              errors.push(`${where} ${qid}: each fix.sources entry must be [sid, description]`);
              fixError = true;
              continue;
            }
            const [sid, desc] = entry;
            if (typeof sid !== 'string' || (sid !== 'inferred' && !d.pack.catalogue.has(sid))) {
              errors.push(`${where} ${qid}: fix.sources sid ${JSON.stringify(sid)} is not in the pack catalogue (or "inferred")`);
              fixError = true;
              continue;
            }
            if (seen.has(sid)) errors.push(`${where} ${qid}: fix.sources lists ${sid} twice`);
            seen.add(sid);
            if (!isValidDescription(desc)) {
              errors.push(`${where} ${qid}: description for ${sid} is ${words(desc)} words; must be 15–25 words`);
              fixError = true;
              continue;
            }
            if (sid === 'inferred') finalSources.push({ sid, citation_text: desc, description: desc, url: '', retrieved_at: '', is_inferred: true, source_strength: 'inferred' });
            else {
              const s = d.pack.catalogue.get(sid);
              finalSources.push({ sid, citation_text: s.citation, description: desc, url: s.url, retrieved_at: '', is_inferred: false, source_strength: s.strength });
            }
          }
        }
        if (descriptions !== null && descriptions !== undefined && !(Array.isArray(descriptions) && descriptions.length === 0)) {
          errors.push(`${where} ${qid}: descriptions must be null when fix.sources is provided (each new source carries its description)`);
          fixError = true;
        }
      } else {
        const curSources = current.sources;
        finalSources.push(...curSources.map((s) => ({ ...s })));
        if (!Array.isArray(descriptions)) {
          errors.push(`${where} ${qid}: descriptions must be an array aligned with the ${curSources.length} current source(s)`);
          fixError = true;
        } else if (descriptions.length !== curSources.length) {
          errors.push(`${where} ${qid}: descriptions has ${descriptions.length} entries but the row has ${curSources.length} source(s)`);
          fixError = true;
        } else {
          for (const [si, val] of descriptions.entries()) {
            const cur = curSources[si];
            if (val === '=') {
              if (!isValidDescription(cur.description)) {
                errors.push(`${where} ${qid}: descriptions[${si}] is "=" but the current description is missing or not 15–25 words`);
                fixError = true;
              }
            } else if (!isValidDescription(val)) {
              errors.push(`${where} ${qid}: descriptions[${si}] is ${words(val)} words; must be 15–25 words`);
              fixError = true;
            } else finalSources[si].description = String(val).trim();
          }
        }
      }
      if (fixError) continue;
      if (fix && 'why' in fix) final.rationale = why;
      final.sources = finalSources;
      const silent = final.opts.length === 0, real = finalSources.filter((s) => !s.is_inferred);
      if (silent) {
        if (finalSources.length === 0) {
          errors.push(`${where} ${qid}: a silence needs at least one source explaining why the body is silent`);
          continue;
        }
        const pair = final.certainty + '+' + final.tolerance;
        if (pair !== 'Not Sure+Discerning' && pair !== 'Certain+Opposed') {
          errors.push(`${where} ${qid}: silence requires Not Sure+Discerning (apathetic) or Certain+Opposed (hostile), got ${pair}`);
          continue;
        }
        if (pair === 'Certain+Opposed' && !real.some((s) => s.source_strength === 'primary' || s.source_strength === 'strong_secondary')) {
          errors.push(`${where} ${qid}: hostile silence (Certain+Opposed) needs a primary or strong_secondary source`);
          continue;
        }
      } else {
        if (finalSources.length === 0) {
          errors.push(`${where} ${qid}: an answered row needs at least one source (use ["inferred", description] for an inference)`);
          continue;
        }
        if (final.certainty === 'Certain') {
          if (real.length === 0) { errors.push(`${where} ${qid}: an inferred answer cannot be Certain`); continue; }
          if (!real.some((s) => s.source_strength === 'primary' || s.source_strength === 'strong_secondary')) {
            errors.push(`${where} ${qid}: Certain requires a primary or strong_secondary source`);
            continue;
          }
        }
      }
      final.answer_text = silent ? '' : optionText(question, final.opts);
      const beforeAudit = errors.length;
      const audit = validateAudit(raw[4] ?? null, { where, qid, question, finalOpts: final.opts, pack: d.pack, errors });
      if (errors.length > beforeAudit) continue;
      const checks = Object.fromEntries(REVIEW_FLAGS.map((ch) => [FLAG_NAMES[ch], !failed.includes(ch)]));
      out.push({
        qid, flags, failed, checks, audit, current: parseSummaryRow(current),
        proposed: fix ? {
          opts: final.opts, answer_text: final.answer_text, certainty: final.certainty, tolerance: final.tolerance,
          why: final.rationale,
          sources: final.sources.map((s) => ({ sid: s.sid, citation_text: s.citation_text, description: s.description, url: s.url, is_inferred: s.is_inferred, source_strength: s.source_strength })),
        } : null,
        descriptions: final.sources.map((s) => ({
          sid: s.sid, citation_text: s.citation_text, is_inferred: s.is_inferred, description: s.description,
          kept: !sourcesChanged && current.sources.find((c) => c.sid === s.sid)?.description === s.description,
        })),
      });
    }
    for (const qid of want.keys()) if (!got.has(qid)) errors.push(`${id}: missing row for ${qid}`);
    parsed[id] = out;
  }
  return { ok: errors.length === 0, errors, parsed };
}
