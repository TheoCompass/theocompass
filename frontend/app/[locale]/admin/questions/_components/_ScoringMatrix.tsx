"use client";
import { useEffect, useId, useMemo, useState } from "react";
import { validateScoring } from "../../../../../../shared/rules/index.js";
import { Button } from "../../../_components/_Button";
import {
  saveQuestionScoringMatrix,
  type RuleFinding,
  type ScoringAxes,
  type ScoringVector,
} from "../_api";
import { fetchSourceRefs } from "../../_source-refs";
import { SourcesPanel } from "./_SourcesPanel";
import {
  EMPTY_DRAFT,
  MATRIX_AXES,
  SCORING_PRECOMPUTE_NOTE,
  axesFrom,
  draftsFrom,
  draftsFromAxes,
  draftsFromOptions,
  type AxisDraft,
  type MatrixDrafts,
  type MatrixOption,
  type MatrixRowModel,
} from "./scoring-matrix-model";
import { pasteFinding, parsePaste } from "./scoring-matrix-paste";
import { usePasteState, useScoringStatus } from "./scoring-matrix-state";
import { MatrixStatus, MatrixTable, OptionLead, PastePanel } from "./scoring-matrix-ui";
import { HiddenScoringMatrix } from "./scoring-matrix-hidden";
export { HiddenScoringMatrix, SCORING_PRECOMPUTE_NOTE };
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
  const [sourcesFor, setSourcesFor] = useState<string | null>(null);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number>>({});
  const {
    saving,
    setSaving,
    serverErrors,
    serverWarnings,
    setServerWarnings,
    error,
    notice,
    setNotice,
    clearStatus,
    reportFailure,
  } = useScoringStatus(onLock);
  const {
    open: pasteOpen,
    setOpen: setPasteOpen,
    text: pasteText,
    changeText: changePasteText,
    clear: clearPaste,
    findings: pasteFindings,
    notice: pasteNotice,
    fail: failPaste,
    succeed: succeedPaste,
  } = usePasteState();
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
  const hasUnstoredVector = options.some(
    (option) => option.id !== "" && option.scoring === null,
  );
  function changeCell(rowKey: string, canonical: string, draft: AxisDraft): void {
    setDrafts((current) => ({
      ...current,
      [rowKey]: { ...(current[rowKey] ?? {}), [canonical]: draft },
    }));
    clearStatus();
  }
  function applyPaste(): void {
    const parsed = parsePaste(pasteText, "options");
    if (parsed.findings.length > 0) {
      failPaste(parsed.findings);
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
      failPaste(findings);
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
    succeedPaste("Applied " + parsed.rows.length + " rows.");
    clearStatus();
  }
  async function save(): Promise<void> {
    setSaving(true);
    clearStatus();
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
      reportFailure(caught);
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
      <OptionLead
        option={option}
        readOnly={readOnly}
        expanded={sourcesFor === option.id}
        sourceCount={sourceCounts[option.id] ?? 0}
        onToggleSources={() =>
          setSourcesFor((current) => (current === option.id ? null : option.id))
        }
      />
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
        <PastePanel
          id={pasteId}
          rows={6}
          placeholder={'JSON {"options": {"GOD_01_A01": {"theol_cons_lib": 0}}} or CSV/TSV with an Answer_ID column and the twelve axis headers.'}
          value={pasteText}
          onChange={changePasteText}
          onApply={applyPaste}
          onClear={clearPaste}
          findings={pasteFindings}
          notice={pasteNotice}
        />
      ) : null}

      <MatrixStatus errors={errors} warnings={serverWarnings} error={error} notice={notice} />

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
