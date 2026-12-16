"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useRouter } from "../../../../../i18n/navigation";
import { AlertTriangle, Info, Plus, Trash2 } from "lucide-react";
import { Breadcrumbs } from "../../../_components/_Breadcrumbs";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { EditorJumpNav } from "../../_components/_EditorJumpNav";
import { EditorSaveBar } from "../../_components/_EditorSaveBar";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import {
  AXIS_KEYS,
  MODE_FLAGS,
  validateQuestion,
} from "../../../../../../shared/rules/index.js";
import {
  RuleErrors,
  createQuestion,
  saveQuestion,
  type QuestionRecordView,
  type RuleFinding,
  type SaveQuestionPayload,
  type ScoringVector,
} from "../_api";
import {
  HiddenScoringMatrix,
  SCORING_PRECOMPUTE_NOTE,
  ScoringMatrix,
} from "./_ScoringMatrix";
import { SourcesPanel } from "./_SourcesPanel";
import { useUnsavedChanges } from "../../_components/_useUnsavedChanges";

/**
 * The single-question editor, shared by the create page and the edit page.
 *
 * Three sections: the metadata fields, the question's hidden-dimensions vector,
 * then the answer options with one scoring matrix below them. The matrix writes
 * the whole question in one PATCH, so the batch save below still never sends a
 * scoring value and cannot overwrite a vector someone just changed.
 *
 * Validation is the shared/rules module the worker imports. It runs on every
 * change here and again inside the worker before the one batch write, so "ok"
 * means the same thing in both places. Warnings are first-class: the save is
 * allowed with them, they are never turned into a 422, and the panel lists them
 * next to the errors instead of hiding them behind a disclosure.
 *
 * `mode` is the view seam: the admin route passes "edit" explicitly, and a
 * future public surface can reuse this component with mode="view" for a
 * read-only rendering. View mode removes every input, button and save control.
 */

const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
const FIELD_LABEL = "meta block";

/**
 * A textarea that grows to its content.
 *
 * The options are prose, not codes: an answer, a label and a description can
 * each run past a single line. A fixed rows value clips them, and the old table
 * hid the rest behind horizontal scroll. Growing in place keeps every character
 * visible without adding a second control.
 */
function AutoGrowTextarea({
  id,
  value,
  readOnly,
  onChange,
  className = "",
}: {
  id: string;
  value: string;
  readOnly: boolean;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (node === null) return;
    const resize = () => {
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight}px`;
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [value]);

  return (
    <textarea
      ref={ref}
      id={id}
      rows={1}
      className={`${FIELD_INPUT} resize-none overflow-hidden break-words ${className}`}
      value={value}
      readOnly={readOnly}
      onChange={onChange}
    />
  );
}

interface DraftFields {
  full_text: string;
  category_code: string;
  priority_score: string;
  include_quick: boolean;
  include_standard: boolean;
  include_deep: boolean;
  display_order_quick: string;
  display_order_standard: string;
  display_order_deep: string;
}

interface OptionDraft {
  /** Stable React key; the row id until the option exists in D1. */
  key: string;
  id: string;
  answer_text: string;
  theological_label: string;
  description: string;
  scoring: Record<string, number | null> | null;
}

function fieldsFrom(record: QuestionRecordView | null): DraftFields {
  if (record === null) {
    return {
      full_text: "",
      category_code: "",
      priority_score: "",
      include_quick: true,
      include_standard: false,
      include_deep: false,
      display_order_quick: "",
      display_order_standard: "",
      display_order_deep: "",
    };
  }
  return {
    full_text: record.full_text,
    category_code: record.category_code,
    priority_score: record.priority_score === null ? "" : String(record.priority_score),
    include_quick: record.modes.quick,
    include_standard: record.modes.standard,
    include_deep: record.modes.deep,
    display_order_quick:
      record.display_order.quick === null ? "" : String(record.display_order.quick),
    display_order_standard:
      record.display_order.standard === null ? "" : String(record.display_order.standard),
    display_order_deep:
      record.display_order.deep === null ? "" : String(record.display_order.deep),
  };
}

function optionsFrom(record: QuestionRecordView | null): OptionDraft[] {
  if (record === null) return [];
  return record.options.map((option) => ({
    key: option.id,
    id: option.id,
    answer_text: option.answer_text,
    theological_label: option.theological_label,
    description: option.description,
    scoring: option.scoring,
  }));
}

/**
 * Snapshot of what this form would write. Scoring vectors are saved by their
 * own matrices and report their own dirty state, so they are left out here.
 */
function snapshotOf(fields: DraftFields, options: OptionDraft[]): string {
  return JSON.stringify({
    fields,
    options: options.map((option) => ({
      key: option.key,
      id: option.id,
      answer_text: option.answer_text,
      theological_label: option.theological_label,
      description: option.description,
    })),
  });
}

function orderValue(value: string): number | null {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const AXIS_COLUMN_SET = new Set<string>(AXIS_KEYS);

const MODE_FIELD_IDS: Record<string, string> = {
  include_quick: "field-mode-quick",
  include_standard: "field-mode-standard",
  include_deep: "field-mode-deep",
};

/** One finding in the sticky summary; clicking it goes to the field it names. */
function FindingRow({
  finding,
  severity,
  onSelect,
}: {
  finding: RuleFinding;
  severity: "error" | "warning";
  onSelect: (finding: RuleFinding) => void;
}) {
  return (
    <li
      data-severity={severity}
      className={
        "flex items-start gap-2 text-meta leading-snug " +
        (severity === "error" ? "text-punch-ink" : "text-ink-muted")
      }
    >
      {severity === "error" ? (
        <AlertTriangle
          aria-hidden="true"
          className="mt-0.5 h-3.5 w-3.5 shrink-0"
          strokeWidth={1.75}
        />
      ) : (
        <Info
          aria-hidden="true"
          className="mt-0.5 h-3.5 w-3.5 shrink-0"
          strokeWidth={1.75}
        />
      )}
      <button
        type="button"
        onClick={() => onSelect(finding)}
        className="inline-flex min-h-[44px] items-start py-1 text-left underline-offset-2 hover:underline focus-visible:underline"
      >
        <span className="font-medium">{finding.column}:</span> {finding.message}
      </button>
    </li>
  );
}

export function QuestionEditor({
  code,
  initial,
  categories,
  onLock,
  mode = "edit",
  backHref,
}: {
  code: string;
  /** Null on the create page; the record on the edit page. */
  initial: QuestionRecordView | null;
  categories: string[];
  onLock: () => void;
  mode?: "edit" | "view";
  backHref?: string;
}) {
  const router = useRouter();
  const readOnly = mode === "view";
  const [fields, setFields] = useState<DraftFields>(() => fieldsFrom(initial));
  const [options, setOptions] = useState<OptionDraft[]>(() => optionsFrom(initial));
  const [nextKey, setNextKey] = useState(0);
  const [serverErrors, setServerErrors] = useState<RuleFinding[]>([]);
  const [serverWarnings, setServerWarnings] = useState<RuleFinding[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  /** The question's hidden-dimensions vector; null until the row exists. */
  const [hidden, setHidden] = useState<ScoringVector | null>(
    () => initial?.hidden_dimensions ?? null,
  );

  const initialSnapshot = useMemo(
    () => snapshotOf(fieldsFrom(initial), optionsFrom(initial)),
    [initial],
  );
  const [savedSnapshot, setSavedSnapshot] = useState(initialSnapshot);
  /**
   * The scoring matrices and the sources panel own their drafts; they report
   * them upward so the leave guard sees every kind of unsaved work.
   */
  const [scoringDirty, setScoringDirty] = useState(false);
  const [hiddenScoringDirty, setHiddenScoringDirty] = useState(false);
  const [sourcesDirty, setSourcesDirty] = useState(false);
  const dirty =
    !readOnly &&
    (snapshotOf(fields, options) !== savedSnapshot ||
      scoringDirty ||
      hiddenScoringDirty ||
      sourcesDirty);
  useUnsavedChanges(dirty);

  const categoryOptions = useMemo(() => {
    const list = [...categories];
    if (fields.category_code !== "" && !list.includes(fields.category_code)) {
      list.unshift(fields.category_code);
    }
    return list;
  }, [categories, fields.category_code]);

  // The shared module is plain JavaScript with inferred return types, so pin the
  // finding shape here — the same {row, column, rule, message} the worker sends.
  const validation = useMemo<{ errors: RuleFinding[]; warnings: RuleFinding[] }>(
    () =>
      (validateQuestion(
        {
          id: initial?.id ?? "",
          category_code: fields.category_code,
          full_text: fields.full_text,
          priority_score: fields.priority_score.trim() === "" ? null : fields.priority_score,
          include_quick: fields.include_quick ? 1 : 0,
          include_standard: fields.include_standard ? 1 : 0,
          include_deep: fields.include_deep ? 1 : 0,
          display_order_quick: orderValue(fields.display_order_quick),
          display_order_standard: orderValue(fields.display_order_standard),
          display_order_deep: orderValue(fields.display_order_deep),
          options: options.map((option) => ({
            id: option.id,
            answer_text: option.answer_text,
            theological_label: option.theological_label,
            description: option.description,
            scoring: option.scoring,
          })),
        },
        { categories, modes: MODE_FLAGS },
      ) as { errors: RuleFinding[]; warnings: RuleFinding[] }),
    [categories, fields, initial?.id, options],
  );

  const errors = serverErrors.length > 0 ? serverErrors : validation.errors;
  const warnings = serverWarnings.length > 0 ? serverWarnings : validation.warnings;
  const panelOk = errors.length === 0;

  /** Any edit invalidates the server's last verdict, so its findings stop pinning the panel. */
  function updateFields(patch: Partial<DraftFields>) {
    setServerErrors([]);
    setServerWarnings([]);
    setFields((current) => ({ ...current, ...patch }));
  }

  function updateOption(key: string, patch: Partial<OptionDraft>) {
    setServerErrors([]);
    setServerWarnings([]);
    setOptions((current) =>
      current.map((option) => (option.key === key ? { ...option, ...patch } : option)),
    );
  }

  function addOption() {
    setServerErrors([]);
    setServerWarnings([]);
    setOptions((current) => [
      ...current,
      {
        key: "new-" + String(nextKey),
        id: "",
        answer_text: "",
        theological_label: "",
        description: "",
        scoring: null,
      },
    ]);
    setNextKey((current) => current + 1);
  }

  function removeOption(key: string) {
    setServerErrors([]);
    setServerWarnings([]);
    setOptions((current) => current.filter((option) => option.key !== key));
  }

  /** Move focus to the control a finding names. Rows are two-based: row 1 is the question. */
  function focusFinding(finding: RuleFinding) {
    const { column, row } = finding;
    let id: string | null = null;
    if (column === "full_text") id = "field-full-text";
    else if (column === "category_code") id = "field-category";
    else if (column === "priority_score") id = "field-priority";
    else if (column === "display_order_quick") id = "field-order-quick";
    else if (column === "display_order_standard") id = "field-order-standard";
    else if (column === "display_order_deep") id = "field-order-deep";
    else if (MODE_FIELD_IDS[column] !== undefined) id = MODE_FIELD_IDS[column];
    else if (column === "options") id = "options-heading";
    else if (column === "answer_text" || column === "theological_label") {
      const option = options[row - 2];
      id =
        option === undefined
          ? "options-heading"
          : (column === "answer_text" ? "option-text-" : "option-label-") + option.key;
    } else if (column === "answer_scoring" || AXIS_COLUMN_SET.has(column)) {
      id = "option-scoring-section";
    }
    if (id === null) return;
    const target = document.getElementById(id);
    if (target === null) return;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }

  function payload(): SaveQuestionPayload {
    const priority = fields.priority_score.trim();
    return {
      full_text: fields.full_text.trim(),
      category_code: fields.category_code,
      priority_score:
        priority === ""
          ? null
          : Number.isFinite(Number(priority))
            ? Number(priority)
            : priority,
      include_quick: fields.include_quick ? 1 : 0,
      include_standard: fields.include_standard ? 1 : 0,
      include_deep: fields.include_deep ? 1 : 0,
      display_order_quick: orderValue(fields.display_order_quick),
      display_order_standard: orderValue(fields.display_order_standard),
      display_order_deep: orderValue(fields.display_order_deep),
      // Scoring is never sent: the worker inserts zeros for a new option and
      // leaves an existing vector alone.
      options: options.map((option) => ({
        id: option.id,
        answer_text: option.answer_text,
        theological_label: option.theological_label,
        description: option.description.trim() === "" ? null : option.description,
      })),
    };
  }

  async function save() {
    setSaving(true);
    setError(null);
    setServerErrors([]);
    setServerWarnings([]);
    try {
      const saved =
        initial === null
          ? await createQuestion(code, payload())
          : await saveQuestion(code, initial.id, payload());
      setSavedAt(new Date().toISOString());
      setServerWarnings(saved.warnings);
      if (initial === null) {
        router.push("/admin/questions/" + encodeURIComponent(saved.record.id));
        return;
      }
      const nextFields = fieldsFrom(saved.record);
      const nextOptions = optionsFrom(saved.record);
      setFields(nextFields);
      setOptions(nextOptions);
      setSavedSnapshot(snapshotOf(nextFields, nextOptions));
    } catch (caught) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
        setServerWarnings(caught.warnings);
      } else {
        const message = caught instanceof Error ? caught.message : "The save failed.";
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLock();
        }
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <ModHeader
        unlocked
        onLock={onLock}
        section={initial === null ? "New question" : "Question"}
        width="reading"
        dirty={dirty}
      />
      <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
        <Container width="reading">
          <Breadcrumbs
            items={[
              { href: "/admin", label: "Moderator" },
              { href: backHref ?? "/admin/questions", label: "Questions" },
              { label: initial?.id ?? "New question" },
            ]}
          />
          <div className="mt-6 flex flex-wrap items-baseline justify-between gap-3">
            <SectionIntro
              level={1}
              size="heading"
              eyebrow="Moderator"
              title={
                readOnly
                  ? "Question"
                  : initial === null
                    ? "New question"
                    : "Edit question"
              }
              lede={
                readOnly
                  ? "Read-only view of the question, its answer options and the 12-axis scoring behind them."
                  : initial === null
                    ? "A question needs its text, a known category and at least two options. Its 12-axis scoring matrix is available once the question has an id."
                    : "Edit the text, the mode flags and the options. The scoring matrix below the options saves the whole question's vectors in one write."
              }
              trailing={initial?.id}
            />
          </div>

          {!readOnly && (
            <EditorSaveBar
              saving={saving}
              dirty={dirty}
              disabled={!panelOk}
              label={
                saving
                  ? "Saving"
                  : initial === null
                    ? "Create question"
                    : "Save question"
              }
              onClick={() => void save()}
              testId="admin-save-question"
            />
          )}

          <EditorJumpNav
            items={[
              { href: "#metadata-heading", label: "Metadata" },
              { href: "#hidden-heading", label: "Hidden dimensions" },
              { href: "#options-heading", label: "Options" },
              ...(initial === null
                ? []
                : [{ href: "#option-scoring-section", label: "Option scoring" }]),
            ]}
          />

          <form
            className="mt-8"
            onSubmit={(event) => {
              event.preventDefault();
              if (!readOnly) {
                void save();
              }
            }}
          >
            <section aria-labelledby="metadata-heading" className="scroll-mt-28">
              <h2 id="metadata-heading" className="text-control font-semibold text-ink">
                Metadata
              </h2>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className={FIELD_LABEL} htmlFor="field-full-text">
                    Full text
                  </label>
                  <textarea
                    id="field-full-text"
                    rows={3}
                    className={FIELD_INPUT + " leading-relaxed"}
                    value={fields.full_text}
                    readOnly={readOnly}
                    onChange={(event) => updateFields({ full_text: event.target.value })}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-category">
                    Category
                  </label>
                  <select
                    id="field-category"
                    className={FIELD_INPUT}
                    value={fields.category_code}
                    disabled={readOnly}
                    onChange={(event) => updateFields({ category_code: event.target.value })}
                  >
                    <option value="">&mdash; select a category &mdash;</option>
                    {categoryOptions.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-priority">
                    Priority score
                  </label>
                  <input
                    id="field-priority"
                    className={FIELD_INPUT}
                    inputMode="decimal"
                    value={fields.priority_score}
                    readOnly={readOnly}
                    onChange={(event) => updateFields({ priority_score: event.target.value })}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-order-quick">
                    Quick display order
                  </label>
                  <input
                    id="field-order-quick"
                    type="number"
                    step="any"
                    className={FIELD_INPUT}
                    value={fields.display_order_quick}
                    readOnly={readOnly}
                    onChange={(event) =>
                      updateFields({ display_order_quick: event.target.value })
                    }
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-order-standard">
                    Standard display order
                  </label>
                  <input
                    id="field-order-standard"
                    type="number"
                    step="any"
                    className={FIELD_INPUT}
                    value={fields.display_order_standard}
                    readOnly={readOnly}
                    onChange={(event) =>
                      updateFields({ display_order_standard: event.target.value })
                    }
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-order-deep">
                    Deep display order
                  </label>
                  <input
                    id="field-order-deep"
                    type="number"
                    step="any"
                    className={FIELD_INPUT}
                    value={fields.display_order_deep}
                    readOnly={readOnly}
                    onChange={(event) =>
                      updateFields({ display_order_deep: event.target.value })
                    }
                  />
                </div>

                <div className="md:col-span-2">
                  <p className={FIELD_LABEL}>Modes</p>
                  <div className="mt-1 flex flex-wrap gap-4">
                    <label className="flex min-h-[44px] items-center gap-2 text-control text-ink">
                      <input
                        id="field-mode-quick"
                        type="checkbox"
                        checked={fields.include_quick}
                        disabled={readOnly}
                        onChange={(event) =>
                          updateFields({ include_quick: event.target.checked })
                        }
                        className="h-4 w-4 accent-cerulean-900"
                      />
                      Quick
                    </label>
                    <label className="flex min-h-[44px] items-center gap-2 text-control text-ink">
                      <input
                        id="field-mode-standard"
                        type="checkbox"
                        checked={fields.include_standard}
                        disabled={readOnly}
                        onChange={(event) =>
                          updateFields({ include_standard: event.target.checked })
                        }
                        className="h-4 w-4 accent-cerulean-900"
                      />
                      Standard
                    </label>
                    <label className="flex min-h-[44px] items-center gap-2 text-control text-ink">
                      <input
                        id="field-mode-deep"
                        type="checkbox"
                        checked={fields.include_deep}
                        disabled={readOnly}
                        onChange={(event) =>
                          updateFields({ include_deep: event.target.checked })
                        }
                        className="h-4 w-4 accent-cerulean-900"
                      />
                      Deep
                    </label>
                  </div>
                </div>
              </div>
            </section>

            {initial !== null && !readOnly ? (
              <div className="mt-4">
                <SourcesPanel
                  code={code}
                  tableName="questions"
                  rowId={initial.id}
                  onLock={onLock}
                  onDirtyChange={setSourcesDirty}
                />
              </div>
            ) : null}

            <div
              className={
                "card sticky top-24 z-20 mt-6 p-3 " +
                (panelOk ? "" : "border-punch-ink")
              }
              aria-live="polite"
            >
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-ink-soft">
                <span className="num text-control font-semibold text-ink">
                  {options.length}
                </span>
                <span>{options.length === 1 ? "option" : "options"}</span>
                <span aria-hidden="true">&middot;</span>
                {panelOk ? (
                  <span className="text-ink-muted">ok</span>
                ) : (
                  <span className="num font-semibold text-punch-ink">
                    {errors.length} {errors.length === 1 ? "error" : "errors"}
                  </span>
                )}
                <span aria-hidden="true">&middot;</span>
                <span className="num">{warnings.length}</span>
                <span>{warnings.length === 1 ? "warning" : "warnings"}</span>
                {savedAt !== null && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="text-ink-muted">
                      saved {new Date(savedAt).toLocaleTimeString()}
                    </span>
                  </>
                )}
              </p>

              {errors.length > 0 && (
                <ul className="mt-2 space-y-1" data-testid="admin-question-errors">
                  {errors.slice(0, 3).map((finding, index) => (
                    <FindingRow
                      key={"error-" + finding.column + "-" + finding.rule + "-" + String(index)}
                      finding={finding}
                      severity="error"
                      onSelect={focusFinding}
                    />
                  ))}
                </ul>
              )}

              {errors.length > 3 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-meta text-ink-soft underline-offset-2 hover:underline">
                    Show all {errors.length} errors
                  </summary>
                  <ul className="mt-2 space-y-1" data-testid="admin-question-errors-more">
                    {errors.slice(3).map((finding, index) => (
                      <FindingRow
                        key={"error-more-" + finding.column + "-" + finding.rule + "-" + String(index)}
                        finding={finding}
                        severity="error"
                        onSelect={focusFinding}
                      />
                    ))}
                  </ul>
                </details>
              )}

              {warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {warnings.map((finding, index) => (
                    <FindingRow
                      key={"warning-" + finding.column + "-" + finding.rule + "-" + String(index)}
                      finding={finding}
                      severity="warning"
                      onSelect={focusFinding}
                    />
                  ))}
                </ul>
              )}
            </div>

            <div className="card mt-6 flex items-start gap-2.5 p-3">
              <Info
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-deep"
                strokeWidth={1.75}
              />
              <p className="text-meta leading-snug text-ink-soft">{SCORING_PRECOMPUTE_NOTE}</p>
            </div>

            <section aria-labelledby="hidden-heading" className="mt-10 scroll-mt-28">
              <h2 id="hidden-heading" className="text-control font-semibold text-ink">
                Hidden dimensions
              </h2>
              <p className="mt-1 text-meta leading-snug text-ink-muted">
                One vector per question, stored apart from the answer options. A question with no
                row starts at zero, and its first save creates it.
              </p>

              {initial === null ? (
                <p className="mt-3 text-meta text-ink-muted">
                  Create the question first &mdash; the hidden row needs its id.
                </p>
              ) : (
                <HiddenScoringMatrix
                  code={code}
                  questionId={initial.id}
                  value={hidden}
                  readOnly={readOnly}
                  onSaved={(vector) => {
                    setServerErrors([]);
                    setServerWarnings([]);
                    setHidden(vector);
                  }}
                  onLock={onLock}
                  onDirtyChange={setHiddenScoringDirty}
                />
              )}
            </section>

            <section aria-labelledby="options-heading" className="mt-10 scroll-mt-28">
              <h2
                id="options-heading"
                tabIndex={-1}
                className="text-control font-semibold text-ink"
              >
                Options
              </h2>
              <p className="mt-1 text-meta leading-snug text-ink-muted">
                At least two options are required. Options appear in the order they were added.
              </p>

              <div className="mt-4 space-y-3">
                {options.length === 0 && (
                  <p className="card p-4 text-meta text-ink-muted">
                    No options yet. Add at least two before saving.
                  </p>
                )}

                {options.map((option, index) => (
                  <div key={option.key} className="card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="meta">Option {index + 1}</p>
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          tone="danger"
                          size="sm"
                          icon={Trash2}
                          onClick={() => removeOption(option.key)}
                        >
                          Remove
                        </Button>
                      )}
                    </div>

                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <label className="min-w-0">
                        <span className={FIELD_LABEL + " mb-1.5"}>Answer text</span>
                        <AutoGrowTextarea
                          id={"option-text-" + option.key}
                          value={option.answer_text}
                          readOnly={readOnly}
                          onChange={(event) =>
                            updateOption(option.key, { answer_text: event.target.value })
                          }
                        />
                      </label>

                      <label className="min-w-0">
                        <span className={FIELD_LABEL + " mb-1.5"}>Theological label</span>
                        <AutoGrowTextarea
                          id={"option-label-" + option.key}
                          value={option.theological_label}
                          readOnly={readOnly}
                          onChange={(event) =>
                            updateOption(option.key, { theological_label: event.target.value })
                          }
                        />
                      </label>

                      <label className="min-w-0 lg:col-span-2">
                        <span className={FIELD_LABEL + " mb-1.5"}>Description</span>
                        <AutoGrowTextarea
                          id={"option-description-" + option.key}
                          value={option.description}
                          readOnly={readOnly}
                          onChange={(event) =>
                            updateOption(option.key, { description: event.target.value })
                          }
                          className="leading-relaxed"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              {!readOnly && (
                <div className="mt-3">
                  <Button variant="secondary" size="sm" icon={Plus} onClick={addOption}>
                    Add option
                  </Button>
                </div>
              )}

              {initial === null ? (
                <p className="mt-4 text-meta text-ink-muted">
                  The scoring matrix opens once the question exists &mdash; options need ids
                  before their 12-axis vectors can be saved.
                </p>
              ) : (
                <div id="option-scoring-section" tabIndex={-1} className="scroll-mt-28 rounded-card">
                  <ScoringMatrix
                    code={code}
                    questionId={initial.id}
                    options={options}
                    readOnly={readOnly}
                    onSaved={(savedOptions) => {
                      setServerErrors([]);
                      setServerWarnings([]);
                      setOptions((current) =>
                        current.map((option) => {
                          const saved = savedOptions.find(
                            (entry) => entry.answer_id === option.id,
                          );
                          return saved === undefined
                            ? option
                            : { ...option, scoring: saved.scoring };
                        }),
                      );
                    }}
                    onLock={onLock}
                    onDirtyChange={setScoringDirty}
                  />
                </div>
              )}
            </section>

            {!readOnly && (
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || !panelOk}
                  data-testid="admin-save-question-bottom"
                >
                  {saving ? "Saving" : initial === null ? "Create question" : "Save question"}
                </Button>
                <p className="text-meta text-ink-muted" aria-busy={saving}>
                  One batch write: the question and its options commit together. The scoring
                  matrix has its own Save above, so this button never overwrites it.
                </p>
              </div>
            )}

            {readOnly && (
              <p className="mt-8 text-meta text-ink-muted">
                Read-only view &mdash; nothing on this page can be changed.
              </p>
            )}

            {error !== null && (
              <p role="alert" className="mt-3 text-meta leading-snug font-medium text-punch-ink">
                {error}
              </p>
            )}
          </form>
        </Container>
      </main>
    </>
  );
}
