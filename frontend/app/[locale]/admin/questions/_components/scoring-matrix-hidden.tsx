"use client";
import { useEffect, useId, useMemo, useState } from "react";
import {
  validateScoring,
} from "../../../../../../shared/rules/index.js";
import { Button } from "../../../_components/_Button";
import {
  saveHiddenDimensions,
  type RuleFinding,
  type ScoringVector,
} from "../_api";
import {
  EMPTY_DRAFT,
  MATRIX_AXES,
  axesFrom,
  draftsFrom,
  draftsFromAxes,
  type AxisDraft,
  type AxisDrafts,
  type MatrixRowModel,
} from "./scoring-matrix-model";
import { pasteFinding, parsePaste } from "./scoring-matrix-paste";
import { usePasteState, useScoringStatus } from "./scoring-matrix-state";
import { MatrixStatus, MatrixTable, PastePanel } from "./scoring-matrix-ui";
interface HiddenScoringMatrixProps {
  code: string;
  questionId: string;
  value: ScoringVector | null;
  onSaved: (value: ScoringVector | null) => void;
  onLock: () => void;
  readOnly?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}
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
    clearStatus();
  }
  function applyPaste(): void {
    const parsed = parsePaste(pasteText, "hidden");
    if (parsed.findings.length > 0) {
      failPaste(parsed.findings);
      return;
    }
    const row = parsed.rows[0];
    if (row === undefined) {
      failPaste([pasteFinding(1, "paste", "The pasted block has no row.")]);
      return;
    }
    const result = validateScoring(
      { question_id: questionId, axes: row.axes },
      { mode: "hidden", row: 1 },
    ) as { ok: boolean; errors: RuleFinding[]; warnings: RuleFinding[] };
    if (!result.ok) {
      failPaste(result.errors);
      return;
    }
    setDrafts(draftsFromAxes(row.axes));
    succeedPaste("Applied 1 row.");
    clearStatus();
  }
  async function save(): Promise<void> {
    setSaving(true);
    clearStatus();
    try {
      const saved = await saveHiddenDimensions(code, questionId, axesFrom(drafts));
      const next = draftsFrom(saved.record.hidden_dimensions);
      setBaseline(next);
      setDrafts(next);
      setServerWarnings(saved.warnings);
      setNotice("Hidden dimensions saved.");
      onSaved(saved.record.hidden_dimensions);
    } catch (caught: unknown) {
      reportFailure(caught);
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
          {readOnly ? "Read-only view" : diff + " cells changed in 1 row"}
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
        <PastePanel
          id={pasteId}
          rows={4}
          placeholder={'JSON {"axes": {"theol_cons_lib": 0}} or a CSV/TSV row under the twelve axis headers.'}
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
        baseline={{ hidden: baseline }}
        readOnly={readOnly}
        leadHeader="Vector"
        caption="Hidden dimensions, twelve axes, zero to one hundred or N/A."
        onChange={changeCell}
      />
    </div>
  );
}
