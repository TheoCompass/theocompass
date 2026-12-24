'use strict';
const fs = require('fs');
function csvEscape(value) { const s = value == null ? '' : String(value); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function makeMatrixHeader(denoms) { return ['Denomination_ID', ...denoms.map(d => d.Denomination_ID)].join(','); }
function writeOverallMatrixCsv(pairwiseMode, denoms, outPath) {
  const ids = denoms.map(d => d.Denomination_ID || d.Name);
  const lookup = new Map();
  for (const row of pairwiseMode.overall) {
    lookup.set(`${row.a}__${row.b}`, row.similarity);
    lookup.set(`${row.b}__${row.a}`, row.similarity);
  }
  const lines = [makeMatrixHeader(denoms)];
  for (const idA of ids) {
    const row = [csvEscape(idA)];
    for (const idB of ids) row.push(csvEscape(lookup.get(`${idA}__${idB}`)));
    lines.push(row.join(','));
  }
  fs.writeFileSync(outPath, lines.join('\n'));
}
function writeSummaryCsv(profiles, outPath, dims) {
  const lines = [[ 'Denomination_ID','Denomination_Name','Mode','ToleranceScore','CertaintyScore', ...dims.map(d => `${d}_avg`) ].join(',')];
  for (const [denomId, obj] of Object.entries(profiles)) {
    for (const [mode, modeData] of Object.entries(obj.modes)) {
      const row = [csvEscape(denomId), csvEscape(obj.denomination.name), csvEscape(mode), csvEscape(modeData.toleranceScore), csvEscape(modeData.certaintyScore), ...dims.map(d => csvEscape(modeData.dimensionStats[d]?.avg ?? 'N/A'))];
      lines.push(row.join(','));
    }
  }
  fs.writeFileSync(outPath, lines.join('\n'));
}
function writePairwiseJson(pairwise, outPath) {
  const ws = fs.createWriteStream(outPath);
  ws.write('{\n');
  const modes = Object.keys(pairwise);
  modes.forEach((mode, index) => {
    ws.write(`  "${mode}": {\n`);
    ws.write(`    "denominations": ${JSON.stringify(pairwise[mode].denominations)},\n`);
    ws.write(`    "overall": ${JSON.stringify(pairwise[mode].overall)},\n`);
    ws.write(`    "byQuestion": {\n`);
    const qKeys = Object.keys(pairwise[mode].byQuestion);
    qKeys.forEach((qid, qIndex) => {
      ws.write(`      "${qid}": ${JSON.stringify(pairwise[mode].byQuestion[qid])}`);
      if (qIndex < qKeys.length - 1) ws.write(',');
      ws.write('\n');
    });
    ws.write('    }\n  }');
    if (index < modes.length - 1) ws.write(',\n');
    else ws.write('\n');
  });
  ws.write('}\n');
  ws.end();
  return ws;
}
module.exports = { writeOverallMatrixCsv, writeSummaryCsv, writePairwiseJson };
