#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseIds, stripJsonFence, cliArgs } from './lib/authoring-script-common.mjs';
import { openDb, groupIds, loadReviewData, REVIEW_DIR } from './lib/review-batch-data.mjs';
import { buildReviewPrompt } from './lib/review-batch-prompt.mjs';
import { validateReviewReply } from './lib/review-batch-validate.mjs';
import { buildReport, formatSummary } from './lib/review-batch-report.mjs';
import { applyReview } from './lib/review-batch-apply.mjs';
import { auditQuickRows } from './lib/review-batch-audit.mjs';
export {
  ROOT,
  CERT,
  TOL,
  REVIEW_FLAGS,
  OPTION_DISPOSITION_STATUSES,
  FLAG_NAMES,
  DESCRIPTION_MIN_WORDS,
  DESCRIPTION_MAX_WORDS,
  selectedOptionIds,
  groupIds,
  scopeQuestions,
  isValidDescription,
  loadFamilyPrecedents,
  loadReviewData,
} from './lib/review-batch-data.mjs';
export { buildReviewPrompt } from './lib/review-batch-prompt.mjs';
export { validateAudit, validateReviewReply } from './lib/review-batch-validate.mjs';
export { buildReport, summarizeReport, formatSummary } from './lib/review-batch-report.mjs';
export { buildApplyPlan, storedSourcesCompatible, applyReview } from './lib/review-batch-apply.mjs';
export { auditQuickRows } from './lib/review-batch-audit.mjs';
async function main() {
  const argv = process.argv.slice(2);
  const { cmd, arg, allArgs, flag } = cliArgs(argv);
  if (!cmd || !['prompt', 'check', 'apply', 'summary', 'quick-audit'].includes(cmd)) {
    console.error('usage: review-batch.mjs prompt|check|apply|summary|quick-audit --ids DENOM_016,DENOM_017 --scope quick [--out file] [--group-size N] [--out-dir dir] [--reply file] [--report file[,more.json]] [--dry-run] [--json] [--strict]');
    process.exit(2);
  }
  if (cmd === 'prompt') {
    const ids = parseIds(arg('ids'));
    const scope = arg('scope', 'quick');
    const groupSizeRaw = arg('group-size');
    if (groupSizeRaw !== undefined) {
      if (arg('out')) {
        console.error('--group-size writes one prompt per group; use --out-dir, not --out');
        process.exit(2);
      }
      const chunks = groupIds(ids, groupSizeRaw);
      const outDir = arg('out-dir') ?? join(REVIEW_DIR, 'prompts');
      mkdirSync(outDir, { recursive: true });
      const manifestPath = arg('manifest') ?? join(outDir, `review-prompts-${scope}.json`);
      const entries = [];
      let totalChars = 0;
      for (const [i, chunk] of chunks.entries()) {
        const data = loadReviewData(chunk, scope);
        const text = buildReviewPrompt(chunk, scope, data);
        totalChars += text.length;
        const tag = String(i + 1).padStart(2, '0');
        const stem = `${scope}-${tag}-${chunk[0]}-${chunk[chunk.length - 1]}`;
        const promptPath = join(outDir, `review-${stem}.txt`);
        writeFileSync(promptPath, text);
        entries.push({
          index: i + 1,
          ids: chunk,
          promptPath,
          replyPath: join(outDir, `reply-${stem}.json`),
          reportPath: join(REVIEW_DIR, `review-${chunk.join('_')}-${scope}.json`),
          chars: text.length,
          tokensEst: Math.round(text.length / 4.5),
        });
      }
      writeFileSync(manifestPath, JSON.stringify({ scope, groupSize: Number(groupSizeRaw), ids, chunks: entries }, null, 2));
      console.log(`review prompts written: ${entries.length} file(s) for ${ids.length} denomination(s), ${totalChars} chars (~${Math.round(totalChars / 4.5)} tokens est.)`);
      for (const e of entries) console.log(`  ${e.index}. ${e.ids.join(', ')} -> ${e.promptPath} (~${e.tokensEst} tokens)`);
      console.log(`manifest: ${manifestPath}`);
      return;
    }
    const data = loadReviewData(ids, scope);
    const text = buildReviewPrompt(ids, scope, data);
    const out = arg('out');
    if (out) {
      writeFileSync(out, text);
      console.log(`review prompt written: ${out} (${text.length} chars, ~${Math.round(text.length / 4.5)} tokens est.) for ${ids.join(', ')} / ${scope}`);
    } else {
      process.stdout.write(text);
    }
    return;
  }
  if (cmd === 'check') {
    const ids = parseIds(arg('ids'));
    const scope = arg('scope', 'quick');
    const replyFile = arg('reply');
    const out = arg('out');
    if (!replyFile) {
      console.error('check requires --reply file');
      process.exit(2);
    }
    const data = loadReviewData(ids, scope);
    const raw = stripJsonFence(readFileSync(replyFile, 'utf8'));
    let reply;
    try {
      reply = JSON.parse(raw);
    } catch (err) {
      console.error(`INVALID review reply: JSON parse failed: ${err.message}`);
      process.exit(1);
      return;
    }
    const v = validateReviewReply(reply, ids, data);
    if (!v.ok) {
      console.error(`INVALID review reply (${v.errors.length} error(s)):\n- ` + v.errors.slice(0, 60).join('\n- '));
      process.exit(1);
      return;
    }
    const report = buildReport(ids, scope, data, v.parsed);
    const reportPath = out ?? join(REVIEW_DIR, `review-${ids.join('_')}-${scope}.json`);
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`VALID review report written: ${reportPath}`);
    console.log(`rows=${report.summary.rows} passAll=${report.summary.passAll} flagged=${report.summary.flaggedRows} ${Object.entries(report.summary.flags).map(([k, n]) => k + '=' + n).join(' ')}`);
    console.log(formatSummary([report]).split('\n').slice(1).join('\n'));
    return;
  }
  if (cmd === 'apply') {
    const files = allArgs('report').flatMap((v) => String(v ?? '').split(',')).map((s) => s.trim()).filter(Boolean);
    if (files.length === 0) {
      console.error('apply requires --report file[,more.json]');
      process.exit(2);
    }
    for (const file of files) {
      const report = JSON.parse(readFileSync(file, 'utf8'));
      const res = await applyReview(report, { dryRun: flag('dry-run') });
      console.log(JSON.stringify({ report: file, ...res }));
      if (!res.ok) process.exit(1);
    }
    return;
  }
  if (cmd === 'summary') {
    const files = allArgs('report').flatMap((v) => String(v ?? '').split(',')).map((s) => s.trim()).filter(Boolean);
    if (files.length === 0) {
      console.error('summary requires --report file[,more.json]');
      process.exit(2);
    }
    const reports = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    console.log(formatSummary(reports));
    return;
  }
  if (cmd === 'quick-audit') {
    const ids = parseIds(arg('ids'));
    const report = auditQuickRows(openDb(), ids);
    if (flag('json')) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`quick audit: ${report.rows} row(s), ${report.summary.issues} issue(s) (weak_evidence=${report.summary.byKind.weak_evidence} sibling_split=${report.summary.byKind.sibling_split})`);
      for (const issue of report.issues) {
        if (issue.kind === 'weak_evidence') {
          console.log(`  WEAK  ${issue.id} ${issue.qid} ${issue.opts.join('+')} | ${issue.tolerance} | real sources=${issue.realSources} distinct=${issue.distinctDocuments}`);
        } else {
          console.log(`  SPLIT ${issue.id} ${issue.qid} ${issue.opts.join('+')} | ${issue.tolerance} | ${issue.family}: ${issue.message}`);
        }
      }
    }
    if (flag('strict') && report.summary.issues > 0) process.exit(1);
    return;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.stack ?? String(err));
    process.exit(1);
  });
}
