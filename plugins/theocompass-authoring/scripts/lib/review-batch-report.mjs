import { REVIEW_FLAGS, OPTION_DISPOSITION_STATUSES, zeroFlags, zeroDispositions } from './review-batch-data.mjs';
function emptyTally() {
  return {
    rows: 0, flagged: 0, passAll: 0, flags: zeroFlags(),
    descriptions: { total: 0, new: 0, kept: 0 },
    certainty: { before: {}, after: {} }, tolerance: { before: {}, after: {} },
    contentChanges: 0, filled: 0, auditedRows: 0, dispositions: zeroDispositions(),
  };
}
function tallyRows(rows) {
  const t = emptyTally();
  for (const r of rows) {
    t.rows++;
    const failed = r.failed ?? [];
    if (failed.length > 0) { t.flagged++; for (const f of failed) t.flags[f]++; } else t.passAll++;
    for (const d of r.descriptions ?? []) {
      t.descriptions.total++;
      t.descriptions[d.kept ? 'kept' : 'new']++;
    }
    if (r.current) {
      for (const [kind, before, after] of [
        ['certainty', r.current.certainty, r.proposed?.certainty ?? r.current.certainty],
        ['tolerance', r.current.tolerance, r.proposed?.tolerance ?? r.current.tolerance],
      ]) {
        t[kind].before[before] = (t[kind].before[before] ?? 0) + 1;
        t[kind].after[after] = (t[kind].after[after] ?? 0) + 1;
      }
    }
    if (r.proposed) t.contentChanges++;
    if (r.current?.missing) t.filled++;
    if (r.audit) {
      t.auditedRows++;
      for (const e of Object.values(r.audit.dispositions ?? {})) if (e?.status in t.dispositions) t.dispositions[e.status]++;
    }
  }
  return t;
}
export function buildReport(ids, scope, data, parsed, meta = {}) {
  const z = emptyTally();
  const summary = {
    scope, denominations: ids.length, rows: 0, flaggedRows: 0, passAll: 0, flags: z.flags,
    descriptions: z.descriptions, certainty: z.certainty, tolerance: z.tolerance,
    contentChanges: 0, filled: 0, auditedRows: 0, dispositions: z.dispositions,
  };
  const out = {};
  for (const id of ids) {
    const rows = parsed[id];
    out[id] = { name: data.denominations[id].name, rows };
    const t = tallyRows(rows);
    summary.rows += t.rows;
    summary.flaggedRows += t.flagged;
    summary.passAll += t.passAll;
    for (const f of REVIEW_FLAGS) summary.flags[f] += t.flags[f];
    for (const k of ['total', 'new', 'kept']) summary.descriptions[k] += t.descriptions[k];
    for (const kind of ['certainty', 'tolerance']) for (const side of ['before', 'after']) {
      for (const [k, n] of Object.entries(t[kind][side])) summary[kind][side][k] = (summary[kind][side][k] ?? 0) + n;
    }
    summary.contentChanges += t.contentChanges;
    summary.filled += t.filled;
    summary.auditedRows += t.auditedRows;
    for (const s of OPTION_DISPOSITION_STATUSES) summary.dispositions[s] += t.dispositions[s];
  }
  return { generatedAt: new Date().toISOString(), ...meta, scope, ids, summary, denominations: out };
}
function flagText(flags) {
  return REVIEW_FLAGS.filter((f) => flags[f] > 0).map((f) => `${f}=${flags[f]}`).join(' ') || 'none';
}
export function summarizeReport(report) {
  const ids = report.ids ?? Object.keys(report.denominations ?? {});
  const denominations = ids.map((id) => {
    const t = tallyRows(report.denominations?.[id]?.rows ?? []);
    return {
      id, name: report.denominations?.[id]?.name ?? '', rows: t.rows, passAll: t.passAll, flagged: t.flagged,
      filled: t.filled, flags: t.flags, descriptions: t.descriptions.total, descriptionsNew: t.descriptions.new,
      contentChanges: t.contentChanges, auditedRows: t.auditedRows, dispositions: t.dispositions,
    };
  });
  const totals = {
    denominations: denominations.length, rows: 0, passAll: 0, flagged: 0, filled: 0,
    flags: zeroFlags(), descriptions: 0, descriptionsNew: 0, contentChanges: 0, auditedRows: 0, dispositions: zeroDispositions(),
  };
  for (const d of denominations) {
    for (const k of ['rows', 'passAll', 'flagged', 'filled', 'descriptions', 'descriptionsNew', 'contentChanges', 'auditedRows']) totals[k] += d[k];
    for (const s of OPTION_DISPOSITION_STATUSES) totals.dispositions[s] += d.dispositions[s];
    for (const f of REVIEW_FLAGS) totals.flags[f] += d.flags[f];
  }
  return { scope: report.scope, generatedAt: report.generatedAt, denominations, totals };
}
function dispositionText(d) {
  return OPTION_DISPOSITION_STATUSES.map((s) => `${s}=${d?.[s] ?? 0}`).join(' ');
}
export function formatSummary(reports) {
  const lines = [];
  for (const report of Array.isArray(reports) ? reports : [reports]) {
    const s = summarizeReport(report);
    const t = s.totals;
    lines.push(`[${s.scope}] ${t.denominations} denomination(s), ${t.rows} rows: pass ${t.passAll}, flagged ${t.flagged} (${flagText(t.flags)}); descriptions new ${t.descriptionsNew}/${t.descriptions}; fixes ${t.contentChanges}${t.filled > 0 ? `; filled ${t.filled} absent row(s)` : ''}${t.auditedRows > 0 ? `; audit rows=${t.auditedRows} ${dispositionText(t.dispositions)}` : ''}`);
    for (const d of s.denominations) {
      lines.push(`  ${d.id} ${d.name}: ${d.rows} rows | pass ${d.passAll} flagged ${d.flagged} (${flagText(d.flags)}) | desc new ${d.descriptionsNew}/${d.descriptions} | fixes ${d.contentChanges}${d.filled > 0 ? `; filled ${d.filled}` : ''}${d.auditedRows > 0 ? ` | audit ${dispositionText(d.dispositions)}` : ''}`);
    }
  }
  return lines.join('\n');
}
