import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
export const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
export const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
};
export const parseIds = (raw) => String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
export const stripJsonFence = (txt) => txt.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
export function cliArgs(argv) {
  const arg = (name, def) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : def;
  };
  const allArgs = (name) => {
    const out = [];
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--' + name && i + 1 < argv.length) out.push(argv[++i]);
    }
    return out;
  };
  const flag = (name) => argv.includes('--' + name);
  return { cmd: argv[0], arg, allArgs, flag };
}
