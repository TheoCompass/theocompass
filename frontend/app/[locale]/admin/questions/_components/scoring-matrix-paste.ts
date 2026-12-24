import {
  AXIS_NA_SENTINEL,
  isAxisNA,
} from "../../../../../../shared/rules/index.js";
import type { RuleFinding } from "../_api";
import { MATRIX_AXES } from "./scoring-matrix-model";
const AXIS_BY_TOKEN = new Map(MATRIX_AXES.map((axis) => [axis.key, axis]));
export type PasteMode = "options" | "hidden";
export interface ParsedRow {
  id: string | null;
  axes: Record<string, number | string>;
  row: number;
}
export interface ParsedPaste {
  rows: ParsedRow[];
  findings: RuleFinding[];
}
export function pasteFinding(
  row: number,
  column: string,
  message: string,
  rule = "scoring_paste",
): RuleFinding {
  return { row, column, rule, message };
}
function normalizeToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}
function pasteValue(raw: unknown): number | string {
  if (typeof raw === "number") return raw;
  if (isAxisNA(raw)) return AXIS_NA_SENTINEL;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") return "";
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) ? numeric : trimmed;
  }
  return String(raw);
}
function emptyPaste(message: string): ParsedPaste {
  return { rows: [], findings: [pasteFinding(1, "paste", message)] };
}
function splitDelimited(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        current += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      cells.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  cells.push(current);
  return cells;
}
function parseJsonPaste(text: string, mode: PasteMode): ParsedPaste {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return emptyPaste("That is not valid JSON.");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return emptyPaste("Expected a JSON object.");
  }
  const root = parsed as Record<string, unknown>;
  let entries: Array<{ id: string | null; vector: unknown }>;
  if (mode === "options") {
    const options = root.options;
    if (options === null || typeof options !== "object" || Array.isArray(options)) {
      return emptyPaste('Expected a JSON object shaped like {"options": {...}}.');
    }
    entries = Object.entries(options as Record<string, unknown>).map(([id, vector]) => ({
      id,
      vector,
    }));
  } else if (root.axes !== undefined) {
    entries = [{ id: null, vector: root.axes }];
  } else if (
    root.options !== null &&
    typeof root.options === "object" &&
    !Array.isArray(root.options)
  ) {
    const values = Object.values(root.options as Record<string, unknown>);
    entries = values.length === 0 ? [] : [{ id: null, vector: values[0] }];
  } else {
    entries = [{ id: null, vector: root }];
  }
  if (entries.length === 0) return emptyPaste("The pasted JSON has no rows.");
  const rows: ParsedRow[] = [];
  const findings: RuleFinding[] = [];
  entries.forEach((entry, index) => {
    const row = index + 1;
    if (
      entry.vector === null ||
      typeof entry.vector !== "object" ||
      Array.isArray(entry.vector)
    ) {
      findings.push(
        pasteFinding(row, "paste", "Each row must be an object of axis names to values."),
      );
      return;
    }
    const vector = entry.vector as Record<string, unknown>;
    const byToken = new Map<string, unknown>();
    for (const [name, value] of Object.entries(vector)) {
      byToken.set(normalizeToken(name), value);
    }
    const axes: Record<string, number | string> = {};
    for (const axis of MATRIX_AXES) {
      if (!byToken.has(axis.key)) {
        findings.push(pasteFinding(row, axis.key, "Missing axis value."));
        continue;
      }
      axes[axis.canonical] = pasteValue(byToken.get(axis.key));
    }
    const id = entry.id === null ? "" : entry.id.trim();
    if (mode === "options" && id === "") {
      findings.push(pasteFinding(row, "Answer_ID", "Missing option id."));
    }
    rows.push({ id: id === "" ? null : id, axes, row });
  });
  return { rows, findings };
}
function parseDelimitedPaste(text: string, mode: PasteMode): ParsedPaste {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");
  if (lines.length < 2) {
    return emptyPaste("Expected a header row and at least one data row.");
  }
  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const header = splitDelimited(lines[0], delimiter).map((cell) => cell.trim());
  const axisIndex = new Map<string, number>();
  let answerIndex = -1;
  header.forEach((name, index) => {
    const token = normalizeToken(name);
    if (AXIS_BY_TOKEN.has(token)) axisIndex.set(token, index);
    if (token === "answer_id") answerIndex = index;
  });
  const missing = MATRIX_AXES.filter((axis) => !axisIndex.has(axis.key));
  if (missing.length > 0) {
    return {
      rows: [],
      findings: missing.map((axis) =>
        pasteFinding(1, axis.key, "The header row is missing this axis."),
      ),
    };
  }
  if (mode === "options" && answerIndex === -1) {
    return {
      rows: [],
      findings: [
        pasteFinding(1, "Answer_ID", "The header row needs an Answer_ID column."),
      ],
    };
  }
  const rows: ParsedRow[] = [];
  const findings: RuleFinding[] = [];
  lines.slice(1).forEach((line, offset) => {
    const row = offset + 2;
    const cells = splitDelimited(line, delimiter);
    const axes: Record<string, number | string> = {};
    for (const axis of MATRIX_AXES) {
      const index = axisIndex.get(axis.key) ?? -1;
      const cell = cells[index] ?? "";
      if (cell.trim() === "") {
        findings.push(pasteFinding(row, axis.key, "Missing axis value."));
        continue;
      }
      axes[axis.canonical] = pasteValue(cell);
    }
    let id: string | null = null;
    if (mode === "options") {
      const rawId = cells[answerIndex]?.trim() ?? "";
      if (rawId === "") findings.push(pasteFinding(row, "Answer_ID", "Missing option id."));
      else id = rawId;
    }
    rows.push({ id, axes, row });
  });
  return { rows, findings };
}
export function parsePaste(text: string, mode: PasteMode): ParsedPaste {
  const trimmed = text.trim();
  if (trimmed === "") {
    return emptyPaste("Paste a JSON object or a CSV/TSV block first.");
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseJsonPaste(trimmed, mode);
  }
  return parseDelimitedPaste(trimmed, mode);
}
