import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
export const ANSWER_CSV_RELATIVE = 'data/TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv';
export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.length > 0 && !(cells.length === 1 && cells[0] === ''));
}
export function parseAnswerTexts(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length === 0) return new Map();
  const header = rows[0].map((cell) => cell.trim());
  const idIdx = header.indexOf('Answer_ID');
  const textIdx = header.indexOf('Answer');
  if (idIdx < 0 || textIdx < 0) return new Map();
  const map = new Map();
  for (const row of rows.slice(1)) {
    const id = (row[idIdx] ?? '').trim();
    if (id) map.set(id, (row[textIdx] ?? '').trim());
  }
  return map;
}
const cache = new Map();
export async function loadAnswerTexts(cwd, csvPath = join(cwd, ANSWER_CSV_RELATIVE)) {
  let info;
  try {
    info = await stat(csvPath);
  } catch {
    return new Map();
  }
  const key = `${csvPath}\u0000${info.mtimeMs}\u0000${info.size}`;
  let pending = cache.get(key);
  if (!pending) {
    for (const existing of [...cache.keys()]) {
      if (existing.startsWith(`${csvPath}\u0000`)) cache.delete(existing);
    }
    pending = readFile(csvPath, 'utf8')
      .then(parseAnswerTexts)
      .catch(() => new Map());
    cache.set(key, pending);
  }
  return pending;
}
