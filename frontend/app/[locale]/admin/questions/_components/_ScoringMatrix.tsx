"use client";

import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, Info } from "lucide-react";

import { Button, cx } from "../../../_components/_Button";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import {
  AXIS_DISPLAY_NAMES,
  AXIS_KEYS,
  AXIS_NA_SENTINEL,
  isAxisNA,
  validateScoring,
} from "../../../../../../shared/rules/index.js";
import {
  RuleErrors,
  saveHiddenDimensions,
  saveQuestionScoringMatrix,
  type RuleFinding,
  type ScoringAxes,
  type ScoringVector,
} from "../_api";
import { fetchSourceRefs } from "../../_source-refs";
import { SourcesPanel } from "./_SourcesPanel";

/**
 * The sentence that used to live in `_ScoringEditor.tsx`. Every scoring surface
 * shows it once, above the editors: a saved matrix is not live until the
 * precompute is rebuilt.
 */
export const SCORING_PRECOMPUTE_NOTE =
  "These scores feed every denomination's match. Saved edits take effect after the match data is rebuilt.";

const DISPLAY_NAMES = AXIS_DISPLAY_NAMES as unknown as Record<string, string>;

/** The twelve matrix columns, derived from AXIS_KEYS — never a second list. */
const MATRIX_AXES = AXIS_KEYS.map((canonical) => {
  const key = canonical.toLowerCase();
  return { canonical, key, label: DISPLAY_NAMES[key] ?? canonical };
});

const AXIS_BY_TOKEN = new Map(MATRIX_AXES.map((axis) => [axis.key, axis]));

interface AxisDraft {
  value: string;
  na: boolean;
}

type AxisDrafts = Record<string, AxisDraft>;
type MatrixDrafts = Record<string, AxisDrafts>;

const EMPTY_DRAFT: AxisDraft = { value: "", na: false };

function draftsFrom(vector: ScoringVector | null): AxisDrafts {
  const drafts: AxisDrafts = {};
  for (const axis of MATRIX_AXES) {
    const has =
      vector !== null && Object.prototype.hasOwnProperty.call(vector, axis.canonical);
    const raw = has ? vector[axis.canonical] : undefined;
    if (has && isAxisNA(raw)) {
      drafts[axis.canonical] = { value: "", na: true };
    } else if (has) {
      drafts[axis.canonical] = { value: String(raw ?? ""), na: false };
    } else {
      drafts[axis.canonical] = { value: vector === null ? "0" : "", na: false };
    }
  }
  return drafts;
}

function draftsFromAxes(axes: Record<string, number | string>): AxisDrafts {
  const drafts: AxisDrafts = {};
  for (const axis of MATRIX_AXES) {
    const raw = axes[axis.canonical];
    if (raw === undefined) {
      drafts[axis.canonical] = { value: "", na: false };
    } else if (isAxisNA(raw)) {
      drafts[axis.canonical] = { value: "", na: true };
    } else {
      drafts[axis.canonical] = { value: String(raw), na: false };
    }
  }
  return drafts;
}

function axesFrom(drafts: AxisDrafts): ScoringAxes {
  const axes: ScoringAxes = {};
  for (const axis of MATRIX_AXES) {
    const draft = drafts[axis.canonical] ?? EMPTY_DRAFT;
    axes[axis.canonical] = draft.na ? AXIS_NA_SENTINEL : draft.value.trim();
  }
  return axes;
}

function draftsFromOptions(options: MatrixOption[]): MatrixDrafts {
  const drafts: MatrixDrafts = {};
  for (const option of options) {
    drafts[option.key] = draftsFrom(option.scoring);
  }
  return drafts;
}

function normalizeToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function pasteFinding(
  row: number,
  column: string,
  message: string,
  rule = "scoring_paste",
): RuleFinding {
  return { row, column, rule, message };
}

function pasteValue(raw: unknown): number | string {
  if (typeof raw === "number") {
    return raw;
  }
  if (isAxisNA(raw)) {
    return AXIS_NA_SENTINEL;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") {
      return "";
    }
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) ? numeric : trimmed;
  }
  return String(raw);
}

type PasteMode = "options" | "hidden";

interface ParsedRow {
  id: string | null;
  axes: Record<string, number | string>;
  row: number;
}

interface ParsedPaste {
  rows: ParsedRow[];
  findings: RuleFinding[];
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

  if (entries.length === 0) {
    return emptyPaste("The pasted JSON has no rows.");
  }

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
    if (AXIS_BY_TOKEN.has(token)) {
      axisIndex.set(token, index);
    }
    if (token === "answer_id") {
      answerIndex = index;
    }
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
      if (rawId === "") {
        findings.push(pasteFinding(row, "Answer_ID", "Missing option id."));
      } else {
        id = rawId;
      }
    }
    rows.push({ id, axes, row });
  });

  return { rows, findings };
}

function parsePaste(text: string, mode: PasteMode): ParsedPaste {
  const trimmed = text.trim();
  if (trimmed === "") {
    return emptyPaste("Paste a JSON object or a CSV/TSV block first.");
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseJsonPaste(trimmed, mode);
  }
  return parseDelimitedPaste(trimmed, mode);
}

function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : "The request failed.";
}

function FindingList({
  findings,
  tone = "error",
}: {
  findings: RuleFinding[];
  tone?: "error" | "warning";
}) {
  if (findings.length === 0) {
    return null;
  }
  return (
    <ul className="mt-2 space-y-1">
      {findings.map((finding, index) => (
        <li
          key={
            tone +
            "-" +
            finding.row +
            "-" +
            finding.column +
            "-" +
            finding.rule +
            "-" +
            index
          }
          data-severity={tone}
          className={cx(
            "flex items-start gap-2 text-meta leading-snug",
            tone === "error" ? "text-punch-ink" : "text-ink-muted",
          )}
        >
          {tone === "error" ? (
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            <span className="font-medium">{finding.column}:</span> {finding.message}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface MatrixRowModel {
  key: string;
  label: string;
  lead: ReactNode;
  draft: AxisDrafts;
  disabled: boolean;
}

function MatrixTable({
  axes,
  rows,
  baseline,
  readOnly,
  leadHeader,
  caption,
  onChange,
  expanded,
}: {
  axes: typeof MATRIX_AXES;
  rows: MatrixRowModel[];
  baseline: MatrixDrafts;
  readOnly: boolean;
  leadHeader: string;
  caption: string;
  onChange: (rowKey: string, canonical: string, draft: AxisDraft) => void;
  expanded?: (rowKey: string) => ReactNode;
}) {
  return (
    <div className="card mt-4 max-h-[70vh] overflow-auto p-0">
      <table className="w-full min-w-[76rem] border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-20 bg-paper-raised">
          <tr className="border-b border-rule">
            <th
              scope="col"
              className="meta sticky left-0 z-10 w-56 min-w-[15rem] bg-paper-raised px-3 py-2.5 text-left font-normal"
            >
              {leadHeader}
            </th>
            {axes.map((axis) => (
              <th
                key={axis.key}
                scope="col"
                title={axis.canonical}
                className="meta min-w-[7.5rem] px-2 py-2.5 text-left align-bottom font-normal"
              >
                {axis.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const extra = expanded?.(row.key);
            return (
              <Fragment key={row.key}>
                <tr className="border-b border-rule last:border-b-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 w-56 min-w-[15rem] max-w-[15rem] bg-paper-raised px-3 py-2 text-left align-top font-normal"
                  >
                    {row.lead}
                  </th>
                  {axes.map((axis) => {
                    const draft = row.draft[axis.canonical] ?? EMPTY_DRAFT;
                    const base = baseline[row.key]?.[axis.canonical] ?? EMPTY_DRAFT;
                    const changed =
                      !readOnly &&
                      (draft.na !== base.na || draft.value.trim() !== base.value.trim());
                    return (
                      <td key={axis.key} className="px-2 py-2 align-top">
                        {readOnly ? (
                          <span className="num text-control text-ink">
                            {draft.na
                              ? AXIS_NA_SENTINEL
                              : draft.value.trim() === ""
                                ? "—"
                                : draft.value}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              inputMode="decimal"
                              aria-label={row.label + " " + axis.label}
                              className={cx(
                                "field num w-16 px-2 py-1.5 text-right text-control text-ink disabled:opacity-50",
                                changed ? "bg-cerulean-100/70" : "bg-paper",
                              )}
                              value={draft.value}
                              disabled={draft.na || row.disabled}
                              onChange={(event) =>
                                onChange(row.key, axis.canonical, {
                                  value: event.target.value,
                                  na: draft.na,
                                })
                              }
                            />
                            <label className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center">
                              <input
                                type="checkbox"
                                aria-label={row.label + " " + axis.label + " N/A"}
                                checked={draft.na}
                                disabled={row.disabled}
                                onChange={(event) =>
                                  onChange(row.key, axis.canonical, {
                                    value: draft.value,
                                    na: event.target.checked,
                                  })
                                }
                                className="h-4 w-4 accent-cerulean-900"
                              />
                            </label>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
                {extra !== undefined && extra !== null ? (
                  <tr className="border-b border-rule last:border-b-0">
                    <td colSpan={axes.length + 1} className="px-3 py-3">
                      {extra}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface MatrixOption {
  key: string;
  id: string;
  answer_text: string;
  scoring: ScoringVector | null;
}

interface ScoringMatrixProps {
  code: string;
  questionId: string;
  options: MatrixOption[];
  onSaved: (
    options: Array<{ answer_id: string; answer_text: string; scoring: ScoringVector }>,
  ) => void;
  onLock: () => void;
  readOnly?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * The per-question scoring matrix: one row per answer option, twelve axis
 * columns, saved in a single PATCH. The diff is measured against the vector the
 * server last returned, so a cell returns to unmarked as soon as it is undone.
 */
export function ScoringMatrix({
  code,
  questionId,
  options,
  onSaved,
  onLock,
  readOnly = false,
  onDirtyChange,
}: ScoringMatrixProps) {
  const pasteId = useId();
  const [baseline, setBaseline] = useState<MatrixDrafts>(() => draftsFromOptions(options));
  const [drafts, setDrafts] = useState<MatrixDrafts>(() => draftsFromOptions(options));
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteFindings, setPasteFindings] = useState<RuleFinding[]>([]);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<RuleFinding[]>([]);
  const [serverWarnings, setServerWarnings] = useState<RuleFinding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sourcesFor, setSourcesFor] = useState<string | null>(null);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    setDrafts((current) => {
      const next: MatrixDrafts = {};
      for (const option of options) {
        next[option.key] = current[option.key] ?? draftsFrom(option.scoring);
      }
      return next;
    });
    setBaseline((current) => {
      let added = false;
      const next: MatrixDrafts = {};
      for (const option of options) {
        if (current[option.key] === undefined) {
          next[option.key] = draftsFrom(option.scoring);
          added = true;
        } else {
          next[option.key] = current[option.key];
        }
      }
      return added ? next : current;
    });
  }, [options]);

  const answerIdKey = useMemo(
    () =>
      options
        .filter((option) => option.id !== "")
        .map((option) => option.id)
        .join("|"),
    [options],
  );

  useEffect(() => {
    if (readOnly || answerIdKey === "") {
      return;
    }
    let cancelled = false;
    const ids = answerIdKey.split("|");
    void Promise.all(
      ids.map(async (id) => {
        try {
          const rows = await fetchSourceRefs(code, "answer_scoring", id);
          return [id, rows.length] as const;
        } catch {
          return [id, 0] as const;
        }
      }),
    ).then((entries) => {
      if (!cancelled) {
        setSourceCounts(Object.fromEntries(entries));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [answerIdKey, code, readOnly]);

  const rowErrors = useMemo(() => {
    const findings: RuleFinding[] = [];
    options.forEach((option, index) => {
      if (option.id === "") {
        return;
      }
      const result = validateScoring(
        {
          answer_id: option.id,
          axes: axesFrom(drafts[option.key] ?? draftsFrom(option.scoring)),
        },
        { mode: "answer", row: index + 1 },
      ) as { ok: boolean; errors: RuleFinding[]; warnings: RuleFinding[] };
      findings.push(...result.errors);
    });
    return findings;
  }, [drafts, options]);

  const diff = useMemo(() => {
    let cells = 0;
    const rows = new Set<string>();
    for (const option of options) {
      const rowDraft = drafts[option.key];
      const rowBase = baseline[option.key];
      if (rowDraft === undefined || rowBase === undefined) {
        continue;
      }
      let rowChanged = false;
      for (const axis of MATRIX_AXES) {
        const draft = rowDraft[axis.canonical] ?? EMPTY_DRAFT;
        const base = rowBase[axis.canonical] ?? EMPTY_DRAFT;
        if (draft.na !== base.na || draft.value.trim() !== base.value.trim()) {
          cells += 1;
          rowChanged = true;
        }
      }
      if (rowChanged) {
        rows.add(option.key);
      }
    }
    return { cells, rows: rows.size };
  }, [baseline, drafts, options]);

  const dirty = !readOnly && diff.cells > 0;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const errors = serverErrors.length > 0 ? serverErrors : rowErrors;
  // An option with no stored vector starts at zeros; the matrix save is what
  // creates that row, so it must stay available before the first edit.
  const hasUnstoredVector = options.some(
    (option) => option.id !== "" && option.scoring === null,
  );

  function changeCell(rowKey: string, canonical: string, draft: AxisDraft): void {
    setDrafts((current) => ({
      ...current,
      [rowKey]: { ...(current[rowKey] ?? {}), [canonical]: draft },
    }));
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
  }

  function applyPaste(): void {
    const parsed = parsePaste(pasteText, "options");
    if (parsed.findings.length > 0) {
      setPasteFindings(parsed.findings);
      setPasteNotice(null);
      return;
    }
    const pending: MatrixDrafts = {};
    const findings: RuleFinding[] = [];
    for (const row of parsed.rows) {
      const id = row.id ?? "";
      const match =
        options.find((option) => option.id === id) ??
        options.find((option) => option.id.toLowerCase() === id.toLowerCase());
      if (match === undefined || match.id === "") {
        findings.push(
          pasteFinding(
            row.row,
            id === "" ? "Answer_ID" : id,
            "No answer option in this question has that id.",
            "scoring_option_unknown",
          ),
        );
        continue;
      }
      const result = validateScoring(
        { answer_id: match.id, axes: row.axes },
        { mode: "answer", row: row.row },
      ) as { ok: boolean; errors: RuleFinding[]; warnings: RuleFinding[] };
      if (!result.ok) {
        findings.push(...result.errors);
        continue;
      }
      pending[match.id] = draftsFromAxes(row.axes);
    }
    if (findings.length > 0) {
      setPasteFindings(findings);
      setPasteNotice(null);
      return;
    }
    setDrafts((current) => {
      const next: MatrixDrafts = { ...current };
      for (const option of options) {
        const replacement = pending[option.id];
        if (replacement !== undefined) {
          next[option.key] = replacement;
        }
      }
      return next;
    });
    setPasteFindings([]);
    setPasteNotice("Applied " + parsed.rows.length + " rows.");
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
  }

  async function save(): Promise<void> {
    setSaving(true);
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
    const payload: Record<string, ScoringAxes> = {};
    for (const option of options) {
      if (option.id === "") {
        continue;
      }
      payload[option.id] = axesFrom(drafts[option.key] ?? draftsFrom(option.scoring));
    }
    try {
      const saved = await saveQuestionScoringMatrix(code, questionId, payload);
      const next: MatrixDrafts = {};
      for (const option of options) {
        const row = saved.record.options.find((entry) => entry.answer_id === option.id);
        next[option.key] =
          row === undefined
            ? (drafts[option.key] ?? draftsFrom(option.scoring))
            : draftsFrom(row.scoring);
      }
      setBaseline(next);
      setDrafts(next);
      setServerWarnings(saved.warnings);
      setNotice("Scoring saved.");
      onSaved(saved.record.options);
    } catch (caught: unknown) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
        setServerWarnings(caught.warnings);
      } else {
        const message = messageOf(caught);
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLock();
          return;
        }
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  const rows: MatrixRowModel[] = options.map((option, index) => ({
    key: option.key,
    label: option.id === "" ? "Option " + (index + 1) : option.id,
    disabled: option.id === "",
    draft: drafts[option.key] ?? draftsFrom(option.scoring),
    lead: (
      <>
        <span className="num block text-micro text-ink-soft">
          {option.id === "" ? "New option" : option.id}
        </span>
        <span
          className="mt-0.5 block max-w-[13rem] whitespace-normal break-words text-control text-ink"
          title={option.answer_text}
        >
          {option.answer_text === "" ? "Untitled option" : option.answer_text}
        </span>
        {!readOnly && option.id !== "" ? (
          <span className="mt-1 block">
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={sourcesFor === option.id}
              aria-controls={"sources-" + option.key}
              onClick={() =>
                setSourcesFor((current) => (current === option.id ? null : option.id))
              }
            >
              Sources
              {(sourceCounts[option.id] ?? 0) > 0 ? (
                <span className="num rounded-full border border-rule px-1.5 text-micro text-ink-soft">
                  {sourceCounts[option.id]}
                </span>
              ) : null}
            </Button>
          </span>
        ) : null}
      </>
    ),
  }));

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="num text-meta text-ink-soft">
          {readOnly
            ? "Read-only view"
            : diff.cells + " cells changed in " + diff.rows + " options"}
        </p>
        {readOnly ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={pasteOpen}
              aria-controls={pasteId}
              onClick={() => setPasteOpen((open) => !open)}
            >
              Paste matrix
            </Button>
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={
                saving || (diff.cells === 0 && !hasUnstoredVector) || errors.length > 0
              }
            >
              {saving ? "Saving" : "Save scoring"}
            </Button>
          </div>
        )}
      </div>

      {pasteOpen && !readOnly ? (
        <div className="mt-3">
          <label className="meta block" htmlFor={pasteId}>
            Paste matrix
          </label>
          <textarea
            id={pasteId}
            rows={6}
            className="field mt-1 w-full bg-paper px-3 py-2 text-control text-ink"
            placeholder={'JSON {"options": {"GOD_01_A01": {"theol_cons_lib": 0}}} or CSV/TSV with an Answer_ID column and the twelve axis headers.'}
            value={pasteText}
            onChange={(event) => {
              setPasteText(event.target.value);
              setPasteFindings([]);
              setPasteNotice(null);
            }}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={applyPaste}>
              Apply pasted matrix
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPasteText("");
                setPasteFindings([]);
                setPasteNotice(null);
              }}
            >
              Clear
            </Button>
          </div>
          <FindingList findings={pasteFindings} />
          {pasteNotice !== null ? (
            <p className="mt-2 text-meta text-ink-muted">{pasteNotice}</p>
          ) : null}
        </div>
      ) : null}

      {errors.length > 0 ? <FindingList findings={errors} /> : null}
      {serverWarnings.length > 0 ? (
        <FindingList findings={serverWarnings} tone="warning" />
      ) : null}
      {error !== null ? (
        <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
          {error}
        </p>
      ) : null}
      {notice !== null ? <p className="mt-2 text-meta text-ink-muted">{notice}</p> : null}

      <MatrixTable
        axes={MATRIX_AXES}
        rows={rows}
        baseline={baseline}
        readOnly={readOnly}
        leadHeader="Option"
        caption="Answer option scoring, twelve axes, zero to one hundred or N/A."
        onChange={changeCell}
        expanded={(rowKey) => {
          const option = options.find((entry) => entry.key === rowKey);
          if (readOnly || sourcesFor === null || option === undefined || option.id !== sourcesFor) {
            return null;
          }
          return (
            <div id={"sources-" + option.key}>
              <SourcesPanel
                code={code}
                tableName="answer_scoring"
                rowId={option.id}
                onLock={onLock}
                onCountChange={(count) =>
                  setSourceCounts((current) => ({ ...current, [option.id]: count }))
                }
              />
            </div>
          );
        }}
      />
    </div>
  );
}

interface HiddenScoringMatrixProps {
  code: string;
  questionId: string;
  value: ScoringVector | null;
  onSaved: (value: ScoringVector | null) => void;
  onLock: () => void;
  readOnly?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * The question's own hidden-dimensions vector: the same matrix with one row and
 * no answer ids. A question with no row starts at zeros; the first save creates
 * the row, because the worker upserts it.
 */
export function HiddenScoringMatrix({
  code,
  questionId,
  value,
  onSaved,
  onLock,
  readOnly = false,
  onDirtyChange,
}: HiddenScoringMatrixProps) {
  const pasteId = useId();
  const [baseline, setBaseline] = useState<AxisDrafts>(() => draftsFrom(value));
  const [drafts, setDrafts] = useState<AxisDrafts>(() => draftsFrom(value));
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteFindings, setPasteFindings] = useState<RuleFinding[]>([]);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<RuleFinding[]>([]);
  const [serverWarnings, setServerWarnings] = useState<RuleFinding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const rowErrors = useMemo(() => {
    const result = validateScoring(
      { question_id: questionId, axes: axesFrom(drafts) },
      { mode: "hidden", row: 1 },
    ) as { ok: boolean; errors: RuleFinding[]; warnings: RuleFinding[] };
    return result.errors;
  }, [drafts, questionId]);

  const errors = serverErrors.length > 0 ? serverErrors : rowErrors;

  const diff = useMemo(() => {
    let cells = 0;
    for (const axis of MATRIX_AXES) {
      const draft = drafts[axis.canonical] ?? EMPTY_DRAFT;
      const base = baseline[axis.canonical] ?? EMPTY_DRAFT;
      if (draft.na !== base.na || draft.value.trim() !== base.value.trim()) {
        cells += 1;
      }
    }
    return cells;
  }, [baseline, drafts]);

  const dirty = !readOnly && diff > 0;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  function changeCell(_rowKey: string, canonical: string, draft: AxisDraft): void {
    setDrafts((current) => ({ ...current, [canonical]: draft }));
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
  }

  function applyPaste(): void {
    const parsed = parsePaste(pasteText, "hidden");
    if (parsed.findings.length > 0) {
      setPasteFindings(parsed.findings);
      setPasteNotice(null);
      return;
    }
    const row = parsed.rows[0];
    if (row === undefined) {
      setPasteFindings([pasteFinding(1, "paste", "The pasted block has no row.")]);
      setPasteNotice(null);
      return;
    }
    const result = validateScoring(
      { question_id: questionId, axes: row.axes },
      { mode: "hidden", row: 1 },
    ) as { ok: boolean; errors: RuleFinding[]; warnings: RuleFinding[] };
    if (!result.ok) {
      setPasteFindings(result.errors);
      setPasteNotice(null);
      return;
    }
    setDrafts(draftsFromAxes(row.axes));
    setPasteFindings([]);
    setPasteNotice("Applied 1 row.");
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
  }

  async function save(): Promise<void> {
    setSaving(true);
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveHiddenDimensions(code, questionId, axesFrom(drafts));
      const next = draftsFrom(saved.record.hidden_dimensions);
      setBaseline(next);
      setDrafts(next);
      setServerWarnings(saved.warnings);
      setNotice("Hidden dimensions saved.");
      onSaved(saved.record.hidden_dimensions);
    } catch (caught: unknown) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
        setServerWarnings(caught.warnings);
      } else {
        const message = messageOf(caught);
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLock();
          return;
        }
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  const rows: MatrixRowModel[] = [
    {
      key: "hidden",
      label: "Hidden dimensions",
      disabled: false,
      draft: drafts,
      lead: (
        <>
          <span className="num block text-micro text-ink-soft">{questionId}</span>
          <span className="mt-0.5 block text-control text-ink">Hidden dimensions</span>
        </>
      ),
    },
  ];

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="num text-meta text-ink-soft">
          {readOnly
            ? "Read-only view"
            : diff + " cells changed in 1 row"}
        </p>
        {readOnly ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={pasteOpen}
              aria-controls={pasteId}
              onClick={() => setPasteOpen((open) => !open)}
            >
              Paste matrix
            </Button>
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={saving || (diff === 0 && value !== null) || errors.length > 0}
            >
              {saving ? "Saving" : "Save hidden"}
            </Button>
          </div>
        )}
      </div>

      {pasteOpen && !readOnly ? (
        <div className="mt-3">
          <label className="meta block" htmlFor={pasteId}>
            Paste matrix
          </label>
          <textarea
            id={pasteId}
            rows={4}
            className="field mt-1 w-full bg-paper px-3 py-2 text-control text-ink"
            placeholder={'JSON {"axes": {"theol_cons_lib": 0}} or a CSV/TSV row under the twelve axis headers.'}
            value={pasteText}
            onChange={(event) => {
              setPasteText(event.target.value);
              setPasteFindings([]);
              setPasteNotice(null);
            }}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={applyPaste}>
              Apply pasted matrix
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPasteText("");
                setPasteFindings([]);
                setPasteNotice(null);
              }}
            >
              Clear
            </Button>
          </div>
          <FindingList findings={pasteFindings} />
          {pasteNotice !== null ? (
            <p className="mt-2 text-meta text-ink-muted">{pasteNotice}</p>
          ) : null}
        </div>
      ) : null}

      {errors.length > 0 ? <FindingList findings={errors} /> : null}
      {serverWarnings.length > 0 ? (
        <FindingList findings={serverWarnings} tone="warning" />
      ) : null}
      {error !== null ? (
        <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
          {error}
        </p>
      ) : null}
      {notice !== null ? <p className="mt-2 text-meta text-ink-muted">{notice}</p> : null}

      <MatrixTable
        axes={MATRIX_AXES}
        rows={rows}
        baseline={{ hidden: baseline }}
        readOnly={readOnly}
        leadHeader="Vector"
        caption="Hidden dimensions, twelve axes, zero to one hundred or N/A."
        onChange={changeCell}
      />
    </div>
  );
}
