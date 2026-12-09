/**
 * File loading and the table view the rules run against.
 *
 * A `Table` keeps the parsed records, a display label per column (blank header
 * cells become `Column 7`, duplicate names keep their position), and a
 * normalized name index. The reference resolver finds the sibling master files
 * a cross-table rule needs by reading only their header row.
 *
 * @module theocompass-validator/table
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseDelimited, sniffDelimiter } from './csv.js';
import { detectKind, normalize } from './schema.js';

/** Largest master file the tool will read. */
export const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** Header sniffing reads at most this many bytes. */
const HEADER_PROBE_BYTES = 256 * 1024;

/**
 * Read a file as UTF-8 text with a size guard.
 * @param {string} path Absolute path.
 * @returns {string} File text.
 */
export function readText(path) {
  const info = statSync(path);
  if (!info.isFile()) throw new Error(`${path} is not a regular file`);
  if (info.size > MAX_FILE_BYTES) {
    throw new Error(
      `${path} is ${(info.size / 1024 / 1024).toFixed(1)} MB; the validator reads at most ${
        MAX_FILE_BYTES / 1024 / 1024
      } MB`,
    );
  }
  return readFileSync(path, 'utf8');
}

/**
 * @param {string} path File path.
 * @param {string} text File text.
 * @returns {',' | '\t'} Delimiter matching the file's actual content.
 */
function chooseDelimiter(path, text) {
  const extension = extname(path).replace('.', '').toLowerCase();
  const preferred = sniffDelimiter(text, extension);
  const probe = parseDelimited(text, preferred);
  if (probe.header !== null && probe.header.fields.length > 1) return preferred;
  const alternative = preferred === ',' ? '\t' : ',';
  const retry = parseDelimited(text, alternative);
  if (retry.header !== null && retry.header.fields.length > probe.header?.fields.length) {
    return alternative;
  }
  return preferred;
}

/**
 * Build display labels for a header row.
 * @param {Array<{fields: string[], line: number}>} record Header record.
 * @returns {string[]} One label per column.
 */
function buildLabels(record) {
  return record.fields.map((cell, index) => {
    const name = String(cell ?? '').trim();
    return name === '' ? `Column ${index + 1}` : name;
  });
}

/**
 * A parsed master file with column-name addressing.
 */
export class Table {
  /**
   * @param {object} input
   * @param {string} input.path Absolute path.
   * @param {string[]} input.labels Display labels.
   * @param {Array<{fields: string[], line: number}>} input.records Data records.
   * @param {',' | '\t'} input.delimiter Delimiter used.
   * @param {Array<{line: number, field: number, message: string}>} input.syntax Parser findings.
   */
  constructor({ path, labels, records, delimiter, syntax }) {
    this.path = path;
    this.labels = labels;
    this.records = records;
    this.delimiter = delimiter;
    this.syntax = syntax;
    /** @type {Map<string, number>} */
    this.index = new Map();
    labels.forEach((label, position) => {
      const key = normalize(label);
      if (key !== '' && !this.index.has(key)) this.index.set(key, position);
    });
  }

  /** Number of data rows. */
  get rowCount() {
    return this.records.length;
  }

  /** Number of columns. */
  get columnCount() {
    return this.labels.length;
  }

  /** Human-readable delimiter name for summaries. */
  get delimiterName() {
    return this.delimiter === '\t' ? 'tab' : 'comma';
  }

  /** @returns {string | undefined} Absolute path. */
  get name() {
    return basename(this.path);
  }

  /**
   * Column position for a header name, tolerant of case and punctuation.
   * @param {string} name Header name.
   * @returns {number} Position, or -1.
   */
  column(name) {
    return this.index.get(normalize(name)) ?? -1;
  }

  /**
   * Whether the table has a column.
   * @param {string} name Header name.
   * @returns {boolean} Presence.
   */
  has(name) {
    return this.column(name) >= 0;
  }

  /**
   * Raw cell text at a position, tolerant of short records.
   * @param {{fields: string[]}} record Data record.
   * @param {number} position Column position.
   * @returns {string} Cell text (`''` when the column is absent).
   */
  static at(record, position) {
    return position >= 0 ? String(record.fields[position] ?? '') : '';
  }

  /**
   * Trimmed cell text by column name.
   * @param {{fields: string[]}} record Data record.
   * @param {string} name Header name.
   * @returns {string} Trimmed cell text.
   */
  text(record, name) {
    return Table.at(record, this.column(name)).trim();
  }
}

/**
 * Parse one file into a table.
 * @param {string} path Absolute path.
 * @returns {Table} Parsed table.
 */
export function loadTable(path) {
  const text = readText(path);
  const delimiter = chooseDelimiter(path, text);
  const parsed = parseDelimited(text, delimiter);
  if (parsed.header === null) {
    return new Table({ path, labels: [], records: [], delimiter, syntax: parsed.syntax });
  }
  if (parsed.header.fields.length === 0) {
    return new Table({ path, labels: [], records: [], delimiter, syntax: parsed.syntax });
  }
  return new Table({
    path,
    labels: buildLabels(parsed.header),
    records: parsed.records,
    delimiter,
    syntax: parsed.syntax,
  });
}

/**
 * Read just enough of a file to classify it.
 * @param {string} path Absolute path.
 * @returns {import('./schema.js').DatasetKind} Detected kind.
 */
export function probeKind(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return 'unknown';
  }
  const head = text.slice(0, HEADER_PROBE_BYTES);
  const extension = extname(path).replace('.', '').toLowerCase();
  const delimiter = sniffDelimiter(head, extension);
  let parsed = parseDelimited(head, delimiter);
  if (parsed.header === null || parsed.header.fields.length < 2) {
    const alternative = delimiter === ',' ? '\t' : ',';
    const retry = parseDelimited(head, alternative);
    if (retry.header !== null && retry.header.fields.length > (parsed.header?.fields.length ?? 0)) {
      parsed = retry;
    }
  }
  if (parsed.header === null) return 'unknown';
  return detectKind(parsed.header.fields.map((cell) => String(cell ?? '')));
}

/**
 * Find the sibling master files a cross-table rule needs.
 *
 * Only the same folder and its `data/` child are searched, so the lookup stays
 * local to the export the user pointed at.
 *
 * @param {string} targetPath Absolute path of the validated file.
 * @param {string} targetKind Its detected kind.
 * @returns {{found: Map<string, string>, scanned: string[]}} Kind -> path map
 *   and the folders that were searched.
 */
export function resolveReferences(targetPath, targetKind) {
  const absolute = resolve(targetPath);
  const folder = dirname(absolute);
  /** @type {string[]} */
  const scanned = [];
  /** @type {Map<string, string[]>} */
  const discovered = new Map();

  const candidateFolders = [folder];
  const dataFolder = join(folder, 'data');
  try {
    if (statSync(dataFolder).isDirectory()) candidateFolders.push(dataFolder);
  } catch {
    /* no data/ beside the file */
  }
  const parentData = join(dirname(folder), 'data');
  try {
    if (parentData !== dataFolder && statSync(parentData).isDirectory()) candidateFolders.push(parentData);
  } catch {
    /* no sibling data/ folder */
  }

  for (const dir of candidateFolders) {
    if (scanned.includes(dir)) continue;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    scanned.push(dir);
    const files = entries
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .filter((name) => /\.(csv|tsv|txt)$/i.test(name))
      .sort();
    for (const name of files) {
      const candidate = join(dir, name);
      if (resolve(candidate) === absolute) continue;
      if (discovered.size >= 6 && targetKind !== 'denominations') continue;
      const kind = probeKind(candidate);
      if (kind === 'unknown') continue;
      const bucket = discovered.get(kind);
      if (bucket === undefined) discovered.set(kind, [candidate]);
      else bucket.push(candidate);
    }
    if (discovered.size >= 6) break;
  }

  /** @type {Map<string, string>} */
  const found = new Map();
  for (const [kind, candidates] of discovered) {
    found.set(kind, pickCandidate(kind, candidates));
  }

  return { found, scanned };
}

/**
 * Choose the sibling file that best matches a dataset kind.
 *
 * Several exports share a kind (both denomination merges and a quiz sequence
 * classify as `questions`), so the most telling file name wins and the
 * shortest name breaks ties.
 *
 * @param {string} kind Dataset kind.
 * @param {string[]} candidates Absolute paths with that kind.
 * @returns {string} Preferred path.
 */
function pickCandidate(kind, candidates) {
  const hints = REFERENCE_NAME_HINTS[kind] ?? [];
  /** @type {{path: string, score: number, length: number}[]} */
  const scored = candidates.map((path) => {
    const name = basename(path).toLowerCase();
    const index = hints.findIndex((hint) => name.includes(hint));
    return { path, score: index < 0 ? hints.length + 1 : index, length: name.length };
  });
  scored.sort((left, right) => {
    if (left.score !== right.score) return left.score - right.score;
    if (left.length !== right.length) return left.length - right.length;
    return left.path < right.path ? -1 : 1;
  });
  return scored[0].path;
}

/** File-name hints that identify the export backing each dataset kind. */
const REFERENCE_NAME_HINTS = {
  questions: ['question_master', 'questions'],
  families: ['famil'],
  answer_matrix: ['scoring', 'answer'],
  answer_options: ['options', 'answer'],
  answer_scoring: ['scoring'],
  hidden_dimensions: ['hidden'],
  denominations: ['denomination'],
};

/**
 * Answer texts grouped by question, from the matrix or a plain options export.
 *
 * @param {Table} table Answer table.
 * @returns {Map<string, string[]>} Question id -> distinct trimmed answer texts.
 */
export function answerTextsByQuestion(table) {
  const result = new Map();
  const questionColumn = table.column('Question_ID');
  const answerColumn = table.column('Answer');
  if (questionColumn < 0 || answerColumn < 0) return result;
  for (const record of table.records) {
    const question = Table.at(record, questionColumn).trim();
    const answer = Table.at(record, answerColumn).trim();
    if (question === '' || answer === '') continue;
    const bucket = result.get(question);
    if (bucket === undefined) result.set(question, [answer]);
    else if (!bucket.includes(answer)) bucket.push(answer);
  }
  return result;
}

/**
 * Answer ids in a table, in row order.
 *
 * @param {Table} table Answer table.
 * @param {string} idColumn Header name of the id column.
 * @returns {Array<{id: string, line: number}>} Ids with their row line.
 */
export function answerIds(table, idColumn) {
  const position = table.column(idColumn);
  if (position < 0) return [];
  return table.records.map((record) => ({
    id: Table.at(record, position).trim(),
    line: record.line,
  }));
}
