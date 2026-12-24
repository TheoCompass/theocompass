#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseIds, cliArgs } from './lib/authoring-script-common.mjs';
import { parseScope } from './lib/onepass-db.mjs';
import { buildPrompt } from './lib/onepass-prompt.mjs';
import { save } from './lib/onepass-save.mjs';
export {
  ROOT,
  CERT,
  TOL,
  lazySilenceQuestionIds,
  legacyDirtyQuestionIds,
  reworkTargets,
  inferredTargets,
} from './lib/onepass-db.mjs';
export { buildPrompt } from './lib/onepass-prompt.mjs';
export { validateReply } from './lib/onepass-validate.mjs';
export { rowToProposals, existingCitationProposals } from './lib/onepass-proposals.mjs';
async function main() {
  const argv = process.argv.slice(2);
  const { cmd, arg, flag } = cliArgs(argv);
  if (!cmd || !['prompt', 'save'].includes(cmd)) {
    console.error('usage: onepass.mjs prompt|save --ids DENOM_004,DENOM_009 --scope quick [--mode rework|inferred|full] [--out file] [--proposals file ...] [--dry-run]');
    process.exit(2);
  }
  const ids = parseIds(arg('ids'));
  const scope = parseScope(arg('scope', 'quick'));
  const mode = arg('mode', 'rework');
  if (cmd === 'prompt') {
    const text = buildPrompt(ids, scope, mode);
    const out = arg('out');
    if (out) { writeFileSync(resolve(out), text); console.error(`wrote ${out} (${text.length} chars, ~${Math.round(text.length / 4)} tokens)`); }
    else process.stdout.write(text + '\n');
    return;
  }
  const files = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--proposals') files.push(resolve(argv[i + 1]));
  if (files.length === 0) { console.error('--proposals <reply.json> is required'); process.exit(2); }
  process.env.ONEPASS_MODE = mode;
  await save(ids, scope, files, flag('dry-run'));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
