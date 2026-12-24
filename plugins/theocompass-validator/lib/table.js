import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseDelimited, sniffDelimiter } from './csv.js';
import { detectKind, normalize } from './schema.js';
export const MAX_FILE_BYTES = 64 * 1024 * 1024;
const HEADER_PROBE_BYTES = 256 * 1024;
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
function buildLabels(record) {
  return record.fields.map((cell, index) => {
    const name = String(cell ?? '').trim();
    return name === '' ? `Column ${index + 1}` : name;
  });
}
export class Table {
  constructor({ path, labels, records, delimiter, syntax }) {
    this.path = path;
    this.labels = labels;
    this.records = records;
    this.delimiter = delimiter;
    this.syntax = syntax;
    this.index = new Map();
    labels.forEach((label, position) => {
      const key = normalize(label);
      if (key !== '' && !this.index.has(key)) this.index.set(key, position);
    });
  }
  get rowCount() {
    return this.records.length;
  }
  get columnCount() {
    return this.labels.length;
  }
  get delimiterName() {
    return this.delimiter === '\t' ? 'tab' : 'comma';
  }
  get name() {
    return basename(this.path);
  }
  column(name) {
    return this.index.get(normalize(name)) ?? -1;
  }
  has(name) {
    return this.column(name) >= 0;
  }
  static at(record, position) {
    return position >= 0 ? String(record.fields[position] ?? '') : '';
  }
  text(record, name) {
    return Table.at(record, this.column(name)).trim();
  }
}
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
export function resolveReferences(targetPath, targetKind) {
  const absolute = resolve(targetPath);
  const folder = dirname(absolute);
  const scanned = [];
  const discovered = new Map();
  const candidateFolders = [folder];
  const dataFolder = join(folder, 'data');
  try {
    if (statSync(dataFolder).isDirectory()) candidateFolders.push(dataFolder);
  } catch {
  }
  const parentData = join(dirname(folder), 'data');
  try {
    if (parentData !== dataFolder && statSync(parentData).isDirectory()) candidateFolders.push(parentData);
  } catch {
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
  const found = new Map();
  for (const [kind, candidates] of discovered) {
    found.set(kind, pickCandidate(kind, candidates));
  }
  return { found, scanned };
}
function pickCandidate(kind, candidates) {
  const hints = REFERENCE_NAME_HINTS[kind] ?? [];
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
const REFERENCE_NAME_HINTS = {
  questions: ['question_master', 'questions'],
  families: ['famil'],
  answer_matrix: ['scoring', 'answer'],
  answer_options: ['options', 'answer'],
  answer_scoring: ['scoring'],
  hidden_dimensions: ['hidden'],
  denominations: ['denomination'],
};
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
export function answerIds(table, idColumn) {
  const position = table.column(idColumn);
  if (position < 0) return [];
  return table.records.map((record) => ({
    id: Table.at(record, position).trim(),
    line: record.line,
  }));
}
