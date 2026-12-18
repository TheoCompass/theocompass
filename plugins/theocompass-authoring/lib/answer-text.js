/**
 * Answer text lookup for review checklists.
 *
 * A review's scoring value stores only `{ option_id, score }`; the human
 * readable answer text lives in the Unified Answer Scoring Matrix master CSV.
 * This module reads that CSV with a small RFC 4180 parser (quoted commas,
 * doubled quotes, embedded newlines) and exposes option_id -> Answer.
 * Missing file is not an error: the renderer falls back to the option id.
 *
 * @module theocompass-authoring/answer-text
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** Workspace-relative path of the answer scoring master. */
export const ANSWER_CSV_RELATIVE = 'data/TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv';

/**
 * Parse CSV text into rows of fields (RFC 4180).
 * @param {string} text
 * @returns {string[][]}
 */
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

/**
 * Build an option_id -> answer text map from the matrix CSV.
 * @param {string} csvText
 * @returns {Map<string, string>}
 */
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

/** Cache keyed by path + mtime + size so edits are picked up. */
const cache = new Map();

/**
 * Load option_id -> answer text for the workspace (empty map when absent).
 * @param {string} cwd Workspace root.
 * @param {string} [csvPath] Override the CSV path.
 * @returns {Promise<Map<string, string>>}
 */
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
