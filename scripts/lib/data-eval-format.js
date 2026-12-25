'use strict';

function truncate(text, length) {
  const value = String(text ?? '');
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

function formatAnswerIdSection(report, lines) {
  const byMode = report.answerIdsByMode || {};
  const modes = Object.keys(byMode);
  if (!modes.length) return;
  lines.push('## Answer_ID comparison', '', 'Answer catalogue is matched by `Answer_ID`; selected answers are reconstructed from the free-text TSV through each snapshot\'s scoring matrix using the builder\'s longest-match rule.', '');
  for (const mode of modes) {
    const { catalog: c, selected: s } = byMode[mode];
    lines.push(`### Mode: ${mode}`, '');
    lines.push(`- Scoring matrix: ${c.rowsOld} → ${c.rowsNew} rows, ${c.commonRows} common IDs, ${c.addedIds.length} added, ${c.removedIds.length} removed.`);
    if (c.addedDetails.length) lines.push(`- Added IDs: ${c.addedDetails.slice(0, 5).map(x => `\`${x.id}\` (${x.questionId}: “${truncate(x.answer, 90)}”)`).join('; ')}${c.addedDetails.length > 5 ? `; +${c.addedDetails.length - 5} more` : ''}.`);
    if (c.removedDetails.length) lines.push(`- Removed IDs: ${c.removedDetails.slice(0, 5).map(x => `\`${x.id}\` (${x.questionId})`).join('; ')}${c.removedDetails.length > 5 ? `; +${c.removedDetails.length - 5} more` : ''}.`);
    lines.push(`- Changes on common IDs: answer text ${c.changedRows.answerText}, description ${c.changedRows.description}, theological label ${c.changedRows.label}; axis values changed on ${c.axisChangedRows}/${c.commonRows} rows (${c.axisChangedCells}/${c.axisCellsCompared} cells).`);
    lines.push(`- Selected Answer_IDs: ${fmt(s.changed, 0)} of ${fmt(s.cellsCompared, 0)} denomination×question cells differ (${fmt(s.same, 0)} identical; ${fmt(s.cellsWithAdded, 0)} cells add an ID, ${fmt(s.cellsWithRemoved, 0)} remove one; ${fmt(s.idAdditions, 0)} additions and ${fmt(s.idRemovals, 0)} removals summed over cells). Empty answer cells: ${fmt(s.oldEmpty, 0)} → ${fmt(s.newEmpty, 0)}; unmatched non-empty answers: baseline ${fmt(s.unmatchedOld, 0)}, candidate ${fmt(s.unmatchedNew, 0)}.`);
    const churn = Object.entries(s.byQuestion).filter(([, value]) => value.changed > 0).sort((a, b) => b[1].changed - a[1].changed).slice(0, 8);
    if (churn.length) lines.push(`- Questions with most selected-ID churn: ${churn.map(([qid, value]) => `${qid} ${value.changed}`).join(', ')}.`);
    const transitions = Object.entries(s.transitions || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (transitions.length) lines.push(`- Most common selected-ID transitions: ${transitions.map(([transition, count]) => `${transition} ×${count}`).join('; ')}.`);
    lines.push('');
  }
}

function fmt(value, digits = 2) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(digits);
  return String(value);
}
function signed(value, digits = 2) { return value === null || value === undefined ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`; }
function pct(value, digits = 1) { return value === null || value === undefined ? '—' : `${(value * 100).toFixed(digits)}%`; }
function row(label, oldValue, newValue, digits = 0) {
  const change = typeof oldValue === 'number' && typeof newValue === 'number' ? newValue - oldValue : null;
  return `| ${label} | ${fmt(oldValue, digits)} | ${fmt(newValue, digits)} | ${change === null ? '—' : (digits === 0 ? signed(change, 0) : signed(change, digits))} |`;
}
function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map(row => Array.isArray(row) ? `| ${row.join(' | ')} |` : row),
  ].join('\n');
}
function formatReport(report, top) {
  const lines = ['# TheoCompass data evaluation', ''];
  lines.push(`- Generated: ${report.meta.generatedAt}`);
  lines.push(`- Baseline: \`${report.meta.baseline.ref}\` @ \`${report.meta.baseline.sha.slice(0, 10)}\``);
  lines.push(`- Candidate: \`${report.meta.candidate.ref}\` @ \`${report.meta.candidate.sha.slice(0, 10)}\`${report.meta.candidate.branch ? ` (branch \`${report.meta.candidate.branch}\`)` : ''}${report.meta.candidate.dataDirty ? ' — uncommitted data changes' : ''}`);
  lines.push(`- Modes: ${report.meta.modes.join(', ')}`);
  lines.push('- Engine: current working-tree `scripts/build_precomputed.js` in eval-only mode');
  lines.push(`- Policies: ${report.policies.map(p => p.policy).join(', ')}`, '');
  if (report.policies.length > 1) {
    lines.push('## Blank-policy check', '');
    for (const mode of report.meta.modes) {
      const literal = report.policies.find(p => p.policy === 'literal')?.modes[mode];
      const apathetic = report.policies.find(p => p.policy === 'apathetic')?.modes[mode];
      if (!literal || !apathetic) continue;
      const strip = profiles => ({ certainty: profiles.certainty, tolerance: profiles.tolerance, dims: profiles.dims });
      const alignmentSame = JSON.stringify(literal.alignment) === JSON.stringify(apathetic.alignment);
      const scoresSame = JSON.stringify(strip(literal.profiles)) === JSON.stringify(strip(apathetic.profiles));
      lines.push(`- ${mode}: alignment ${alignmentSame ? 'identical' : 'differs'} between literal and apathetic; certainty/tolerance/dimension scores ${scoresSame ? 'identical' : 'differ'}. Profile answered cells: baseline literal ${fmt(literal.profiles.answered.oldSum, 0)} / apathetic ${fmt(apathetic.profiles.answered.oldSum, 0)}; candidate literal ${fmt(literal.profiles.answered.newSum, 0)} / apathetic ${fmt(apathetic.profiles.answered.newSum, 0)}.`);
    }
    lines.push('');
  }
  formatAnswerIdSection(report, lines);
  for (const p of report.policies) {
    lines.push(`## Blank policy: ${p.policy}`, '');
    lines.push(`- Build data versions: baseline \`${p.builds.old.dataVersion}\`, candidate \`${p.builds.new.dataVersion}\``);
    lines.push(`- Build warnings: baseline ${p.builds.old.warnings.length}, candidate ${p.builds.new.warnings.length}`);
    if (p.builds.old.warnings.length) lines.push(`  - Baseline: ${p.builds.old.warnings.slice(0, 5).join('; ')}`);
    if (p.builds.new.warnings.length) lines.push(`  - Candidate: ${p.builds.new.warnings.slice(0, 5).join('; ')}`);
    lines.push(`- Fully blank cells converted to apathetic silence (all questions in TSV): baseline ${p.converted.old}, candidate ${p.converted.new}`, '');
    for (const [mode, data] of Object.entries(p.modes)) {
      const raw = p.rawByMode[mode], a = data.alignment, fam = data.families;
      lines.push(`### Mode: ${mode}`, '', '#### Raw data', '');
      lines.push(table(['Metric', 'Baseline', 'Candidate', 'Change'], [
        row('Answer cells', raw.old.answers, raw.new.answers),
        row('Fully blank cells', raw.old.fullBlanks, raw.new.fullBlanks),
        row('Apathetic silences', raw.old.apatheticSilences, raw.new.apatheticSilences),
        row('Hostile silences', raw.old.hostileSilences, raw.new.hostileSilences),
        row('Invalid labelled blanks', raw.old.invalidLabeledBlanks, raw.new.invalidLabeledBlanks),
        row('Answers missing certainty', raw.old.answersMissingCertainty, raw.new.answersMissingCertainty),
        row('Answers missing tolerance', raw.old.answersMissingTolerance, raw.new.answersMissingTolerance),
        row('Hidden weights > 0', raw.old.hidden.nonzeroWeights, raw.new.hidden.nonzeroWeights),
        row('Hidden weight sum', raw.old.hidden.totalWeight, raw.new.hidden.totalWeight, 1),
        row('Scoring rows (mode questions, by Answer_ID)', raw.old.scoring.rows, raw.new.scoring.rows),
      ]));
      const d = raw.diff;
      lines.push(`- Compared ${fmt(d.cellsCompared, 0)} denom×question cells; ${fmt(d.changedCells, 0)} changed (answer ${fmt(d.changedAnswer, 0)}, certainty ${fmt(d.changedCertainty, 0)}, tolerance ${fmt(d.changedTolerance, 0)}).`);
      const transitions = Object.entries(d.transitions).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}: ${v}`).join('; ');
      if (transitions) lines.push(`- State transitions: ${transitions}.`);
      lines.push(`- Hidden weights: ${d.hiddenChangedCells} changed cells across ${d.hiddenQuestionsChanged} questions.`);
      lines.push(`- Scoring matrix by Answer_ID: ${d.scoringCommonRows} common rows, +${d.scoringAddedRows}/−${d.scoringRemovedRows} IDs, ${d.scoringAxisChangedCells} axis cells changed on common rows (answer text ${d.scoringAnswerTextChanged}, description ${d.scoringDescriptionChanged}, theological label ${d.scoringLabelChanged}).`, '');
      lines.push('#### Alignment', '');
      lines.push(table(['Metric', 'Baseline', 'Candidate'], [
        `| Mean | ${fmt(a.old.mean, 2)} | ${fmt(a.new.mean, 2)} |`,
        `| Median | ${fmt(a.old.median, 2)} | ${fmt(a.new.median, 2)} |`,
        `| SD | ${fmt(a.old.sd, 2)} | ${fmt(a.new.sd, 2)} |`,
        `| Min | ${fmt(a.old.min, 2)} | ${fmt(a.new.min, 2)} |`,
        `| Max | ${fmt(a.old.max, 2)} | ${fmt(a.new.max, 2)} |`,
        `| P05 | ${fmt(a.old.p05, 2)} | ${fmt(a.new.p05, 2)} |`,
        `| P95 | ${fmt(a.old.p95, 2)} | ${fmt(a.new.p95, 2)} |`,
        `| Pairs below 50 | ${fmt(a.below50.old, 0)} | ${fmt(a.below50.new, 0)} |`,
        `| Pairs above 75 | ${fmt(a.above75.old, 0)} | ${fmt(a.above75.new, 0)} |`,
        `| Pairs above 90 | ${fmt(a.above90.old, 0)} | ${fmt(a.above90.new, 0)} |`,
      ]));
      const delta = a.delta;
      lines.push(`- Compared ${fmt(a.pairCount, 0)} pairs across ${fmt(a.idsCompared, 0)} denominations. Delta (new − old): mean ${signed(delta.mean)}, median ${signed(delta.median)}, SD ${fmt(delta.sd)}, range ${signed(delta.min)}…${signed(delta.max)}; ${fmt(delta.up, 0)} up, ${fmt(delta.down, 0)} down; Pearson r ${fmt(a.pearson, 3)}.`);
      lines.push(`- Threshold crossings: below 50 old→new ${fmt(a.crossesBelow50.oldToNew, 0)}, new→old ${fmt(a.crossesBelow50.newToOld, 0)}.`, '');
      lines.push('Largest pair movements:', '', table(['Pair', 'Old', 'New', 'Δ'], [
        ...a.movers.up.map(m => `| ${m.a} — ${m.b} | ${fmt(m.old)} | ${fmt(m.new)} | ${signed(m.delta)} |`),
        ...a.movers.down.map(m => `| ${m.a} — ${m.b} | ${fmt(m.old)} | ${fmt(m.new)} | ${signed(m.delta)} |`),
      ]), '');
      lines.push('Largest denomination mean movements:', '', table(['Denomination', 'Old mean', 'New mean', 'Δ', 'Rank old→new'], a.byDenom.slice(0, top).map(dm =>
        `| ${dm.id} | ${fmt(dm.oldMean)} | ${fmt(dm.newMean)} | ${signed(dm.delta)} | ${dm.rankOld}→${dm.rankNew} |`)), '');
      lines.push('Most changed question means (incl. diagonal pairs):', '', table(['Question', 'Old', 'New', 'Δ'], [
        ...data.questions.mostIncreased.slice(0, Math.min(5, top)).map(q => `| ${q.qid} | ${fmt(q.old)} | ${fmt(q.new)} | ${signed(q.delta)} |`),
        ...data.questions.mostDecreased.slice(0, Math.min(5, top)).map(q => `| ${q.qid} | ${fmt(q.old)} | ${fmt(q.new)} | ${signed(q.delta)} |`),
      ]), '');
      const prof = data.profiles;
      lines.push(`Profile coverage/scores: answered cells total ${fmt(prof.answered.oldSum, 0)} → ${fmt(prof.answered.newSum, 0)} (Δ ${signed(prof.answered.sumDelta, 0)}); certainty mean ${fmt(prof.certainty.oldMean)} → ${fmt(prof.certainty.newMean)} (Δ ${signed(prof.certainty.meanDelta)}, mean |Δ| ${fmt(prof.certainty.meanAbsDelta)}); tolerance mean ${fmt(prof.tolerance.oldMean)} → ${fmt(prof.tolerance.newMean)} (Δ ${signed(prof.tolerance.meanDelta)}, mean |Δ| ${fmt(prof.tolerance.meanAbsDelta)}).`, '');
      lines.push('Dimension coordinate shifts:', '', table(['Dimension', 'Old mean', 'New mean', 'Mean Δ', 'Mean |Δ|'], prof.dims.map(dm =>
        `| ${dm.dim} | ${fmt(dm.oldMean)} | ${fmt(dm.newMean)} | ${signed(dm.meanDelta)} | ${fmt(dm.meanAbsDelta)} |`)), '');
      lines.push(`Family separation (candidate taxonomy): same-family top-1 ${pct(fam.old.top1SameFamilyRate)} → ${pct(fam.new.top1SameFamilyRate)}; top-5 share ${pct(fam.old.top5SameFamilyShare)} → ${pct(fam.new.top5SameFamilyShare)}; within−between gap ${fmt(fam.old.gap)} → ${fmt(fam.new.gap)}; nearest-neighbor top-1 retention ${pct(fam.nearestTop1Retention)}.`, '');
    }
  }
  return lines.join('\n') + '\n';
}

function formatMetric(value, def) {
  if (value === null || value === undefined) return '—';
  return def.percent ? pct(value, def.digits ?? 1) : fmt(value, def.digits ?? 2);
}
function signedMetric(value, def) {
  if (value === null || value === undefined) return '—';
  if (def.percent) return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(def.digits ?? 1)} pp`;
  return signed(value, def.digits ?? 2);
}
function formatFactorReport(report, top) {
  const [first, second] = report.meta.factors;
  const lines = ['# TheoCompass data comparison — 2×2 factor ablation', ''];
  lines.push(`- Generated: ${report.meta.generatedAt}`);
  lines.push(`- Baseline: \`${report.meta.baseline.ref}\` @ \`${report.meta.baseline.sha.slice(0, 10)}\``);
  lines.push(`- Candidate: \`${report.meta.candidate.ref}\` @ \`${report.meta.candidate.sha.slice(0, 10)}\`${report.meta.candidate.branch ? ` (branch \`${report.meta.candidate.branch}\`)` : ''}${report.meta.candidate.dataDirty ? ' — uncommitted data changes' : ''}`);
  lines.push(`- Modes: ${report.meta.modes.join(', ')}`);
  lines.push('- Engine: current working-tree `scripts/build_precomputed.js` in eval-only mode');
  lines.push('- Design: 2×2 factorial; level 0 = baseline files, level 1 = candidate files. Each variant rebuilds the matrices from the selected file combination.', '');
  lines.push('## Factors', '');
  for (const factor of report.meta.factors) {
    lines.push(`- **${factor.label}**: ${factor.keys.map(key => `\`${key}\` (${DATA_FILES[key]})`).join(', ')}`);
  }
  lines.push('', 'All six data files are assigned to exactly one factor, so the variant grid is a complete partition of the data changes. In particular, the denomination answer TSV and the answer-scoring matrix are kept in the same factor when answers are free-text strings matched against the matrix.', '');
  formatAnswerIdSection(report, lines);
  for (const p of report.factorial.policies) {
    lines.push(`## Results — blank policy: ${p.policy}`, '');
    lines.push(`- Builds: ${Object.entries(p.builds).sort(([a], [b]) => a.localeCompare(b)).map(([code, build]) => `\`${code}\` warnings ${build.warnings.length}`).join('; ')}`);
    lines.push(`- Fully blank TSV cells converted to apathetic silence: baseline ${p.converted.old}, candidate ${p.converted.new}`, '');
    for (const [mode, data] of Object.entries(p.modes)) {
      const factorCols = [first.label, second.label];
      lines.push(`### Mode: ${mode}`, '', '#### Variant summary', '');
      lines.push(table(['Variant', ...factorCols, 'Mean', 'Median', 'SD', '<50', '>75'], data.variants.map(v => [
        `\`${v.code}\``, ...v.levels, fmt(v.alignment.mean), fmt(v.alignment.median), fmt(v.alignment.sd),
        fmt(v.alignment.below50, 0), fmt(v.alignment.above75, 0),
      ])));
      lines.push('');
      lines.push(table(['Variant', ...factorCols, 'Family gap', 'Same-family top-1', 'Nearest retention', 'Certainty', 'Tolerance', 'Answered cells'], data.variants.map(v => [
        `\`${v.code}\``, ...v.levels, fmt(v.families.gap), pct(v.families.top1SameFamilyRate), pct(v.families.nearestTop1Retention),
        fmt(v.profiles.certaintyMean), fmt(v.profiles.toleranceMean), fmt(v.profiles.answeredSum, 0),
      ])));
      lines.push('');
      lines.push(`Family metrics use the candidate (historical) family taxonomy for all four variants, so the taxonomy change is not mixed into the alignment comparison. Baseline (alignment-cluster) taxonomy reference — same-family top-1: ${data.variants.map(v => `${v.code} ${pct(v.familiesBaselineTaxonomy.top1SameFamilyRate)}`).join(', ')}; within−between gap: ${data.variants.map(v => `${v.code} ${fmt(v.familiesBaselineTaxonomy.gap)}`).join(', ')}.`);
      lines.push('', '#### Effect decomposition', '');
      lines.push('`10` is first factor candidate / second baseline; `01` is first baseline / second candidate; `11` is both candidate. Single-factor deltas and interaction compare with `00`; interaction = both − first-only − second-only + baseline.', '');
      lines.push(table(['Metric', '00 baseline', '10', '01', '11', 'Δ first alone', 'Δ second alone', 'Δ both', 'Interaction'], data.effects.map(e => [
        e.label, formatMetric(e.baseline, e), formatMetric(e.firstOnly, e), formatMetric(e.secondOnly, e), formatMetric(e.both, e),
        signedMetric(e.firstAlone, e), signedMetric(e.secondAlone, e), signedMetric(e.bothDelta, e), signedMetric(e.interaction, e),
      ])));
      const meanEff = data.effects.find(e => e.key === 'alignmentMean');
      lines.push('');
      lines.push(`Mean alignment: baseline ${fmt(meanEff.baseline)} → both ${fmt(meanEff.both)} (Δ ${signed(meanEff.bothDelta)}). Single-factor effects from baseline: ${first.label} alone ${signed(meanEff.firstAlone)}, ${second.label} alone ${signed(meanEff.secondAlone)}. Average main effects over the other factor's two levels: ${first.label} ${signed(meanEff.firstMainEffect)}, ${second.label} ${signed(meanEff.secondMainEffect)}; interaction ${signed(meanEff.interaction)}.`, '');
      lines.push('#### Question-level effects', '');
      lines.push(`Question means include diagonal pairs. Comparing single-factor effect magnitudes from baseline: ${first.label} is larger on ${data.questionDominance.first} questions, ${second.label} on ${data.questionDominance.second}, ties ${data.questionDominance.tie}.`, '');
      lines.push(table(['Question', 'Baseline', `Δ ${first.label} alone`, `Δ ${second.label} alone`, 'Δ both', 'Interaction'], data.questionEffects.slice(0, Math.max(8, top)).map(q => [
        q.qid, fmt(q.baseline), signed(q.firstAlone), signed(q.secondAlone), signed(q.bothDelta), signed(q.interaction),
      ])));
      lines.push('', '#### Dimension coordinate effects', '');
      lines.push(table(['Dimension', 'Baseline mean', `Δ ${first.label} alone`, `Δ ${second.label} alone`, 'Δ both', 'Interaction'], data.dimEffects.map(d => [
        d.dim, fmt(d.baseline), signed(d.firstAlone), signed(d.secondAlone), signed(d.bothDelta), signed(d.interaction),
      ])));
      lines.push('');
    }
  }
  return lines.join('\n') + '\n';
}

function formatParameterMixReport(report, top) {
  const factors = report.meta.mixFactors;
  const factorKeys = factors.map(factor => factor.key);
  const short = { answer: 'A', certainty: 'C', tolerance: 'T', hidden: 'H' };
  const shortOf = key => short[key] || key;
  const lines = ['# TheoCompass data comparison — 2^4 parameter mix', ''];
  lines.push(`- Generated: ${report.meta.generatedAt}`);
  lines.push(`- Baseline: \`${report.meta.baseline.ref}\` @ \`${report.meta.baseline.sha.slice(0, 10)}\``);
  lines.push(`- Candidate: \`${report.meta.candidate.ref}\` @ \`${report.meta.candidate.sha.slice(0, 10)}\`${report.meta.candidate.branch ? ` (branch \`${report.meta.candidate.branch}\`)` : ''}${report.meta.candidate.dataDirty ? ' — uncommitted data changes' : ''}`);
  lines.push(`- Modes: ${report.meta.modes.join(', ')}`);
  lines.push('- Engine: current working-tree `scripts/build_precomputed.js` in eval-only mode');
  lines.push('- Design: full 2^4 factorial; 0 = baseline value, 1 = candidate value. All 16 variants are rebuilt from the selected parameter values.', '');
  lines.push('## Factors', '');
  for (const factor of factors) {
    const detail = factor.key === 'answer'
      ? 'denomination TSV answer text + `Unified Answer Scoring Matrix.csv`, switched together because TSV answers are free-text strings matched against scoring rows'
      : factor.key === 'hidden'
        ? '`Hidden Dimensions.csv` (question-by-dimension weights)'
        : `denomination TSV \`${factor.key}\` labels`;
    lines.push(`- **${shortOf(factor.key)} — ${factor.label}** (\`${factor.key}\`): ${detail}`);
  }
  const firstPolicy = report.parameterMix.policies[0];
  const stats = firstPolicy.mixStats;
  lines.push('', 'All question metadata, quiz sequences and family labels are held at candidate; family cohesion is measured with the candidate taxonomy for every variant (baseline-taxonomy and own-taxonomy sensitivity are retained in JSON). Certainty and tolerance are swapped only on denomination×question cells answered in both snapshots. If only one snapshot has an answer, or neither has one, the whole cell (answer + certainty + tolerance) follows the answer level; this keeps blank and silence states coherent instead of inventing labels for an absent answer.', '');
  lines.push(`Mixing scope across all TSV question columns: ${fmt(stats.cells, 0)} cells; ${fmt(stats.bothAnswered, 0)} answered in both snapshots (C/T independently swappable), ${fmt(stats.bundleCells, 0)} bundled to the answer source (${fmt(stats.oneSideAnswered, 0)} answered on only one side, ${fmt(stats.nonAnswered, 0)} non-answered on both).`, '');
  formatAnswerIdSection(report, lines);
  for (const policy of report.parameterMix.policies) {
    lines.push(`## Results — blank policy: ${policy.policy}`, '');
    const warningCodes = Object.entries(policy.builds).sort(([a], [b]) => a.localeCompare(b)).filter(([, build]) => build.warnings.length);
    lines.push(`- Build warnings: ${warningCodes.length ? warningCodes.map(([code, build]) => `\`${code}\` ×${build.warnings.length}`).join(', ') : 'none'}`);
    const warningMessages = new Map();
    for (const [code, build] of warningCodes) {
      for (const warning of build.warnings) {
        if (!warningMessages.has(warning)) warningMessages.set(warning, []);
        warningMessages.get(warning).push(code);
      }
    }
    for (const [message, codes] of [...warningMessages.entries()].slice(0, 4)) {
      lines.push(`  - ${truncate(message, 190)} (variants: ${codes.join(', ')})`);
    }
    if (warningMessages.size > 4) lines.push(`  - +${warningMessages.size - 4} more distinct warning messages in JSON`);
    lines.push(`- Fully blank TSV cells converted to apathetic silence: baseline ${policy.converted.old}, candidate ${policy.converted.new}`, '');
    for (const [mode, data] of Object.entries(policy.modes)) {
      lines.push(`### Mode: ${mode}`, '', '#### 16-variant alignment summary', '');
      lines.push(table(['Code', ...factorKeys.map(shortOf), 'Mean', 'Median', 'SD', '<50', '>75'], data.variants.map(v => [
        `\`${v.code}\``, ...v.levels, fmt(v.alignment.mean), fmt(v.alignment.median), fmt(v.alignment.sd),
        fmt(v.alignment.below50, 0), fmt(v.alignment.above75, 0),
      ])));
      lines.push('');
      lines.push(table(['Code', ...factorKeys.map(shortOf), 'Family gap', 'Same-family top-1', 'Nearest retention', 'Certainty', 'Tolerance', 'Answered cells'], data.variants.map(v => [
        `\`${v.code}\``, ...v.levels, fmt(v.families.gap), pct(v.families.top1SameFamilyRate), pct(v.families.nearestTop1Retention),
        fmt(v.profiles.certaintyMean), fmt(v.profiles.toleranceMean), fmt(v.profiles.answeredSum, 0),
      ])));
      const meanEff = data.effects.find(effect => effect.key === 'alignmentMean');
      const totalAbs = meanEff.factors.reduce((sum, factor) => sum + Math.abs(factor.mainEffect), 0);
      lines.push('', '#### Mean-alignment factor effects', '');
      lines.push('`Avg at 0/1` pools the 8 contexts with that factor at baseline/candidate. `Average effect` = new mean − old mean over all contexts. `Alone` = single switch from all-old baseline, `In full candidate` = all-new minus the variant with only this factor reverted to baseline. `Share` is the absolute average effect divided by the sum of absolute average effects.', '');
      lines.push(table(['Factor', 'Avg at 0', 'Avg at 1', 'Average effect', 'Alone vs all-old', 'In full candidate', 'Share of |avg effect|'], meanEff.factors.map(factor => [
        `${shortOf(factor.key)} — ${factors.find(item => item.key === factor.key).label}`,
        fmt(factor.level0Mean), fmt(factor.level1Mean), signed(factor.mainEffect), signed(factor.baselineAlone), signed(factor.candidateUndo),
        totalAbs > 0 ? pct(Math.abs(factor.mainEffect) / totalAbs) : '—',
      ])));
      const largest = [...meanEff.factors].sort((a, b) => Math.abs(b.mainEffect) - Math.abs(a.mainEffect))[0];
      lines.push('');
      lines.push(`All-old → all-new mean alignment: ${fmt(meanEff.baseline)} → ${fmt(meanEff.candidate)} (Δ ${signed(meanEff.totalDelta)}). Largest average effect: **${shortOf(largest.key)} — ${factors.find(item => item.key === largest.key).label}** (${signed(largest.mainEffect)} alignment points; alone from baseline ${signed(largest.baselineAlone)}; in full candidate ${signed(largest.candidateUndo)}).`);
      lines.push('');
      lines.push('#### Other metrics — all-old, all-new and average factor effects', '');
      lines.push(table(['Metric', 'All-old', 'All-new', 'Δ all', ...factorKeys.map(shortOf)], data.effects.map(effect => [
        effect.label, formatMetric(effect.baseline, effect), formatMetric(effect.candidate, effect), signedMetric(effect.totalDelta, effect),
        ...factorKeys.map(key => signedMetric(effect.factors.find(factor => factor.key === key).mainEffect, effect)),
      ])));
      lines.push('', '#### Pairwise interactions on mean alignment', '');
      lines.push('Interaction = m11 − m10 − m01 + m00, averaged over the other factors\' contexts. Positive means the two candidate changes reinforce each other.', '');
      lines.push(table(['Pair', 'Average interaction'], meanEff.interactions.map(interaction => [
        interaction.pair.map(shortOf).join(' × '), signed(interaction.effect),
      ])));
      lines.push('', '#### Question-level main effects', '');
      const questionRows = data.questionEffects.slice(0, Math.max(8, top));
      lines.push(table(['Question', ...factorKeys.map(shortOf), 'All-old', 'All-new', 'Δ'], questionRows.map(q => [
        q.qid, ...factorKeys.map(key => signed(q.main[key])), fmt(q.baseline), fmt(q.candidate), signed(q.totalDelta),
      ])));
      lines.push('');
      lines.push(`Largest absolute average main effect by question: ${factorKeys.map(key => `${shortOf(key)} ${data.questionDominance[key]}`).join(', ')}, ties ${data.questionDominance.tie}. Question means use the builder's question-level output.`, '');
    }
  }
  return lines.join('\n') + '\n';
}


module.exports = {
  fmt, signed, pct, row, table, truncate, formatMetric, signedMetric, formatAnswerIdSection,
  formatReport, formatFactorReport, formatParameterMixReport,
};
