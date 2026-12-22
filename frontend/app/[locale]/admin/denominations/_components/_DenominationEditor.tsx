"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, BookOpen, ChevronDown, Search } from "lucide-react";
import { Breadcrumbs } from "../../../_components/_Breadcrumbs";
import { Button } from "../../../_components/_Button";
import { Dialog } from "../../../_components/_Dialog";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { EditorJumpNav } from "../../_components/_EditorJumpNav";
import { EditorSaveBar } from "../../_components/_EditorSaveBar";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import { CERTAINTY_LABELS, TOLERANCE_LABELS } from "../../../../../../shared/rules/labels.js";
import { QUIZ_CATEGORY_SHORT_LABELS } from "../../../christian-denominations/_constants";
import { validateDenomination } from "../../../../../../shared/rules/index.js";
import {
  RuleErrors,
  saveDenomination,
  type AnswerOptionView,
  type AnswerView,
  type DenominationDetail,
  type DenominationError,
  type QuestionView,
  type ValidationSummary,
} from "../_api";
import { SourcesPanel } from "../../questions/_components/_SourcesPanel";
import {
  UNSAVED_CHANGES_MESSAGE,
  useUnsavedChanges,
} from "../../_components/_useUnsavedChanges";

/**
 * The single-denomination editor.
 *
 * One page, not a wizard: the header fields sit above a list of every question
 * in the selected mode, and each row picks an option instead of typing one. The
 * mode chips filter what is rendered — the record itself is per question, so
 * GOD_01 is edited once and the chips only decide which rows are on screen.
 *
 * Validation is the same shared/rules module the worker imports. It runs on
 * every keystroke (so the panel and the row highlights are live) and again on
 * the server before the batch write; because both sides import the same code,
 * "ok" means the same thing in both places.
 */

type Mode = "all" | "quick" | "standard" | "deep";

const MODES: Array<{ value: Mode; label: string }> = [
  { value: "all", label: "All" },
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
];

interface DraftFields {
  name: string;
  family: string;
  is_active: boolean;
  founded_year: string;
  region_origin: string;
  description: string;
  est_members_global: string;
}

const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
const FIELD_LABEL = "meta block";

function snapshotOf(
  fields: DraftFields,
  answers: Record<string, AnswerView>,
): string {
  return JSON.stringify({
    fields,
    answers: Object.keys(answers)
      .sort()
      .map((key) => answers[key]),
  });
}

const ANSWER_COLUMN = /^(.*)_(Answer|Certainty|Tolerance)$/;

/** The field id a validation column names, or null when no single field owns it. */
function findingFieldId(column: string): string | null {
  if (column === "Family") return "field-family";
  if (column === "Description") return "field-description";
  const match = ANSWER_COLUMN.exec(column);
  if (match === null) return null;
  const prefix =
    match[2] === "Answer" ? "answer-" : match[2] === "Certainty" ? "certainty-" : "tolerance-";
  return prefix + match[1];
}

/** The option whose text the cell starts with, for the read-only axis preview. */
function primaryOption(question: QuestionView, cell: string): AnswerOptionView | undefined {
  const exact = question.options.find((option) => option.answer_text === cell);
  if (exact !== undefined) return exact;
  return [...question.options]
    .sort((left, right) => right.answer_text.length - left.answer_text.length)
    .find(
      (option) =>
        cell === option.answer_text ||
        cell.startsWith(`${option.answer_text}, `),
    );
}

/** Sentinel values of the first-class silence choices in the stance select. */
const SILENCE_APATHETIC = "__silence_apathetic__";
const SILENCE_HOSTILE = "__silence_hostile__";

type SilenceKind = "apathetic" | "hostile";

/**
 * The silence a row records, if any. A silence is a blank answer explained by
 * one of the two canonical judgement pairs (shared/rules/labels.js).
 */
function silenceKindOf(answer: AnswerView | undefined): SilenceKind | null {
  if (answer === undefined || answer.answer_text.trim() !== "") return null;
  if (answer.certainty === "Not Sure" && answer.tolerance === "Discerning") return "apathetic";
  if (answer.certainty === "Certain" && answer.tolerance === "Opposed") return "hostile";
  return null;
}

/** A question is recorded when it has an answer or a silence stance. */
function isRecorded(answer: AnswerView | undefined): boolean {
  return (
    answer !== undefined &&
    (answer.answer_text.trim() !== "" || silenceKindOf(answer) !== null)
  );
}

export function DenominationEditor({
  detail,
  code,
  onLock,
  tabs,
  backHref,
}: {
  detail: DenominationDetail["data"];
  code: string;
  onLock: () => void;
  /** The Record/Matrix switcher, owned by the page so both views share it. */
  tabs?: ReactNode;
  /** The filtered list the record was opened from. */
  backHref?: string;
}) {
  const [fields, setFields] = useState<DraftFields>({
    name: detail.denomination.name,
    family: detail.denomination.family,
    is_active: detail.denomination.is_active,
    founded_year: detail.denomination.founded_year ?? "",
    region_origin: detail.denomination.region_origin ?? "",
    description: detail.denomination.description ?? "",
    est_members_global:
      detail.denomination.est_members_global === null
        ? ""
        : String(detail.denomination.est_members_global),
  });
  const [answers, setAnswers] = useState<Record<string, AnswerView>>(() => {
    const initial: Record<string, AnswerView> = {};
    for (const answer of detail.answers) {
      initial[answer.question_id] = answer;
    }
    return initial;
  });
  const [mode, setMode] = useState<Mode>("all");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [onlyUnanswered, setOnlyUnanswered] = useState(false);
  const [serverErrors, setServerErrors] = useState<DenominationError[]>([]);
  const [serverValidation, setServerValidation] = useState<ValidationSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  /** Question whose per-datum citations are open, if any. */
  const [sourcesFor, setSourcesFor] = useState<string | null>(null);
  /** The record's own citations panel holds a typed, unsubmitted citation. */
  const [sourcesDirty, setSourcesDirty] = useState(false);
  /** The per-answer dialog's citations panel holds a typed, unsubmitted citation. */
  const [dialogSourcesDirty, setDialogSourcesDirty] = useState(false);
  /** Field to focus after a finding cleared the filters that were hiding it. */
  const pendingFocusRef = useRef<string | null>(null);
  const [focusAttempt, setFocusAttempt] = useState(0);

  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshotOf(fields, answers));
  const dirty = snapshotOf(fields, answers) !== savedSnapshot || sourcesDirty;
  useUnsavedChanges(dirty || dialogSourcesDirty);

  function closeSourcesDialog() {
    if (dialogSourcesDirty && !window.confirm(UNSAVED_CHANGES_MESSAGE)) return;
    setSourcesFor(null);
  }

  const context = useMemo(
    () => ({
      questions: detail.questions.map((question) => ({ id: question.id })),
      optionsByQuestion: new Map(
        detail.questions.map((question) => [
          question.id,
          question.options.map((option) => option.answer_text),
        ]),
      ),
      families: new Set(detail.families),
    }),
    [detail],
  );

  const answeredCount = useMemo(
    () =>
      Object.values(answers).filter(isRecorded).length,
    [answers],
  );

  const silenceCount = useMemo(
    () =>
      Object.values(answers).filter((answer) => silenceKindOf(answer) !== null).length,
    [answers],
  );

  const validation = useMemo(
    () =>
      validateDenomination(
        {
          id: detail.denomination.id,
          name: fields.name,
          family: fields.family,
          is_active: fields.is_active,
          description: fields.description,
          answers: Object.values(answers).map((answer) => ({
            question_id: answer.question_id,
            answer_text: answer.answer_text,
            certainty: answer.certainty,
            tolerance: answer.tolerance,
          })),
        },
        context,
      ),
    [answers, context, detail.denomination.id, fields],
  );

  const modeQuestions = useMemo(
    () =>
      [...detail.questions]
        .filter((question) => mode === "all" || question.modes[mode])
        .sort((left, right) => {
          const leftOrder =
            mode === "all"
              ? (left.display_order.quick ?? Number.MAX_SAFE_INTEGER)
              : (left.display_order[mode] ?? Number.MAX_SAFE_INTEGER);
          const rightOrder =
            mode === "all"
              ? (right.display_order.quick ?? Number.MAX_SAFE_INTEGER)
              : (right.display_order[mode] ?? Number.MAX_SAFE_INTEGER);
          return leftOrder - rightOrder || left.id.localeCompare(right.id);
        }),
    [detail.questions, mode],
  );

  const modeCounts = useMemo(() => {
    const counts: Record<Mode, number> = {
      all: detail.questions.length,
      quick: 0,
      standard: 0,
      deep: 0,
    };
    for (const question of detail.questions) {
      if (question.modes.quick) counts.quick += 1;
      if (question.modes.standard) counts.standard += 1;
      if (question.modes.deep) counts.deep += 1;
    }
    return counts;
  }, [detail.questions]);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    for (const question of detail.questions) seen.add(question.category_code ?? "GEN");
    return Array.from(seen).sort((left, right) => left.localeCompare(right));
  }, [detail.questions]);

  const filteredQuestions = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return modeQuestions.filter((question) => {
      if (category !== "all" && (question.category_code ?? "GEN") !== category) return false;
      if (onlyUnanswered && isRecorded(answers[question.id])) return false;
      if (needle === "") return true;
      return (
        question.id.toLowerCase().includes(needle) ||
        question.full_text.toLowerCase().includes(needle)
      );
    });
  }, [answers, category, modeQuestions, onlyUnanswered, search]);

  /** Questions under their topic, in the canvas order the API already set. */
  const questionGroups = useMemo(() => {
    const groups = new Map<string, QuestionView[]>();
    for (const question of filteredQuestions) {
      const code = question.category_code ?? "GEN";
      const existing = groups.get(code);
      if (existing) existing.push(question);
      else groups.set(code, [question]);
    }
    return Array.from(groups, ([code, questions]) => ({ code, questions }));
  }, [filteredQuestions]);

  /** Open the first topic on a long list; open everything when the list is short. */
  const openGroupsByDefault = filteredQuestions.length > 40;

  const errors = serverErrors.length > 0 ? serverErrors : validation.errors;

  useEffect(() => {
    const id = pendingFocusRef.current;
    if (id === null) return;
    const target = document.getElementById(id);
    if (target === null) return;
    pendingFocusRef.current = null;
    const group = target.closest("details");
    if (group !== null) group.open = true;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }, [focusAttempt]);

  /**
   * Clicking a finding reveals the field it names. A row filtered out by the
   * current mode/search/unanswered filter is brought back before focusing.
   */
  function focusFinding(finding: DenominationError) {
    const id = findingFieldId(finding.column);
    if (id === null) return;
    const target = document.getElementById(id);
    if (target !== null) {
      const group = target.closest("details");
      if (group !== null) group.open = true;
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
      return;
    }
    pendingFocusRef.current = id;
    setSearch("");
    setCategory("all");
    setOnlyUnanswered(false);
    setMode("all");
    setFocusAttempt((current) => current + 1);
  }

  /** Any edit invalidates the server's last verdict, so its errors stop pinning the panel. */
  function updateFields(patch: Partial<DraftFields>) {
    setServerErrors([]);
    setFields((current) => ({ ...current, ...patch }));
  }

  function setAnswer(questionId: string, patch: Partial<AnswerView>) {
    setServerErrors([]);
    setAnswers((current) => {
      const existing = current[questionId] ?? {
        question_id: questionId,
        answer_text: "",
        certainty: "",
        tolerance: "",
      };
      const next: AnswerView = { ...existing, ...patch, question_id: questionId };
      // Keep a blank-answer row while it carries labels: it is either a
      // recorded silence or an in-progress pair the validation panel reports.
      if (
        next.answer_text.trim() === "" &&
        next.certainty.trim() === "" &&
        next.tolerance.trim() === ""
      ) {
        const rest = { ...current };
        delete rest[questionId];
        return rest;
      }
      return { ...current, [questionId]: next };
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    setServerErrors([]);
    try {
      const saved = await saveDenomination(code, detail.denomination.id, "PATCH", {
        name: fields.name,
        family: fields.family,
        is_active: fields.is_active,
        founded_year: fields.founded_year.trim() === "" ? null : fields.founded_year,
        region_origin: fields.region_origin.trim() === "" ? null : fields.region_origin,
        description: fields.description.trim() === "" ? null : fields.description,
        est_members_global:
          fields.est_members_global.trim() === "" ? null : Number(fields.est_members_global),
        answers: Object.values(answers),
      });
      const next: Record<string, AnswerView> = {};
      for (const answer of saved.answers) next[answer.question_id] = answer;
      setAnswers(next);
      setSavedSnapshot(snapshotOf(fields, next));
      setServerValidation(saved.validation);
      setSavedAt(new Date().toISOString());
    } catch (caught) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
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

  const panelOk = errors.length === 0;

  return (
    <>
      <ModHeader unlocked onLock={onLock} section="Denomination" width="reading" dirty={dirty} />
      <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
        <Container width="reading">
          <Breadcrumbs
            items={[
              { href: "/admin", label: "Moderator" },
              { href: backHref ?? "/admin/denominations", label: "Denominations" },
              { label: detail.denomination.id },
            ]}
          />
          <div className="mt-4">{tabs}</div>
          <div className="mt-6 flex flex-wrap items-baseline justify-between gap-3">
            <SectionIntro
              level={1}
              size="heading"
              eyebrow="Moderator"
              title={fields.name === "" ? detail.denomination.id : fields.name}
              lede="Edit the record and its answers. The mode chips filter which questions are on screen; the record itself is per question."
              trailing={detail.denomination.id}
            />
          </div>

          <EditorSaveBar
            saving={saving}
            dirty={dirty}
            disabled={!panelOk}
            label={saving ? "Saving" : "Save record"}
            onClick={() => void save()}
            testId="admin-save-denomination"
          />

          <EditorJumpNav
            items={[
              { href: "#record-heading", label: "Record" },
              { href: "#answers-heading", label: "Answers" },
            ]}
          />

          <form
            className="mt-8"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <section aria-labelledby="record-heading" className="scroll-mt-28">
              <h2 id="record-heading" className="text-control font-semibold text-ink">
                Record
              </h2>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className={FIELD_LABEL} htmlFor="field-name">
                    Name
                  </label>
                  <input
                    id="field-name"
                    className={FIELD_INPUT}
                    value={fields.name}
                    onChange={(event) =>
                      updateFields({ name: event.target.value })
                    }
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-family">
                    Family
                  </label>
                  <select
                    id="field-family"
                    className={FIELD_INPUT}
                    value={fields.family}
                    onChange={(event) =>
                      updateFields({ family: event.target.value })
                    }
                  >
                    {detail.families.map((family) => (
                      <option key={family} value={family}>
                        {family}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-members">
                    Estimated members (global)
                  </label>
                  <input
                    id="field-members"
                    className={FIELD_INPUT}
                    inputMode="numeric"
                    value={fields.est_members_global}
                    onChange={(event) =>
                      updateFields({ est_members_global: event.target.value })
                    }
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-founded">
                    Founded
                  </label>
                  <input
                    id="field-founded"
                    className={FIELD_INPUT}
                    value={fields.founded_year}
                    onChange={(event) =>
                      updateFields({ founded_year: event.target.value })
                    }
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL} htmlFor="field-region">
                    Region of origin
                  </label>
                  <input
                    id="field-region"
                    className={FIELD_INPUT}
                    value={fields.region_origin}
                    onChange={(event) =>
                      updateFields({ region_origin: event.target.value })
                    }
                  />
                </div>

                <div className="md:col-span-2">
                  <label className={FIELD_LABEL} htmlFor="field-description">
                    Description
                  </label>
                  <textarea
                    id="field-description"
                    rows={3}
                    className={`${FIELD_INPUT} leading-relaxed`}
                    value={fields.description}
                    onChange={(event) =>
                      updateFields({ description: event.target.value })
                    }
                  />
                  <p className="mt-1.5 text-meta text-ink-muted">
                    Required for every active record.
                  </p>
                </div>

                <label className="mt-1 flex min-h-[44px] items-center gap-2 text-control text-ink">
                  <input
                    type="checkbox"
                    checked={fields.is_active}
                    onChange={(event) =>
                      updateFields({ is_active: event.target.checked })
                    }
                    className="h-4 w-4 accent-cerulean-900"
                  />
                  Active
                </label>
              </div>
            </section>

            <details className="mt-4">
              <summary className="meta inline-flex min-h-[44px] cursor-pointer items-center text-ink-muted">Record sources</summary>
              <div className="mt-2">
                <SourcesPanel
                  code={code}
                  tableName="denominations"
                  rowId={detail.denomination.id}
                  onLock={onLock}
                  onDirtyChange={setSourcesDirty}
                />
              </div>
            </details>

            <section aria-labelledby="answers-heading" className="mt-10 scroll-mt-28">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="answers-heading" className="text-control font-semibold text-ink">
                  Answers
                </h2>
                <div role="group" aria-label="Question mode" className="flex flex-wrap gap-1.5">
                  {MODES.map((option) => {
                    const active = mode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setMode(option.value)}
                        className={[
                          "meta inline-flex min-h-[44px] items-center gap-1 rounded-card border px-2.5 py-1 transition-colors",
                          active
                            ? "border-cerulean-900 bg-cerulean-900 text-paper"
                            : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink",
                        ].join(" ")}
                      >
                        {option.label}
                        <span className="num">{modeCounts[option.value]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-end gap-2">
                <label className="min-w-[12rem] flex-1">
                  <span className={FIELD_LABEL}>Find a question</span>
                  <span className="relative mt-1.5 block">
                    <Search
                      aria-hidden
                      className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                      strokeWidth={1.75}
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Question text or id"
                      className={`${FIELD_INPUT} pl-8`}
                    />
                  </span>
                </label>

                <label className="min-w-[10rem]">
                  <span className={FIELD_LABEL}>Topic</span>
                  <select
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    className={`${FIELD_INPUT} mt-1.5`}
                  >
                    <option value="all">All topics</option>
                    {categories.map((code) => (
                      <option key={code} value={code}>
                        {QUIZ_CATEGORY_SHORT_LABELS[code] ?? code}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex min-h-[44px] items-center gap-2 pb-2 text-control text-ink-soft">
                  <input
                    type="checkbox"
                    checked={onlyUnanswered}
                    onChange={(event) => setOnlyUnanswered(event.target.checked)}
                    className="h-4 w-4 accent-cerulean-900"
                  />
                  Unanswered only
                </label>
              </div>

              <div
                className={`card sticky top-24 z-20 mt-4 p-3 ${
                  panelOk ? "" : "border-punch-ink"
                }`}
                aria-live="polite"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-ink-soft">
                  <span className="num text-control font-semibold text-ink">
                    {answeredCount}
                  </span>
                  <span>answered</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="num">{filteredQuestions.length}</span>
                  <span>shown</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>
                    <span className="num text-control font-semibold text-ink">
                      {silenceCount}
                    </span>{" "}
                    silent
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  {panelOk ? (
                    <span className="text-ink-muted">ok</span>
                  ) : (
                    <span className="num font-semibold text-punch-ink">
                      {errors.length} {errors.length === 1 ? "error" : "errors"}
                    </span>
                  )}
                  {savedAt !== null && (
                    <>
                      <span aria-hidden="true">&middot;</span>
                      <span className="text-ink-muted">
                        saved {new Date(savedAt).toLocaleTimeString()}
                      </span>
                    </>
                  )}
                  {serverValidation !== null && (
                    <>
                      <span aria-hidden="true">&middot;</span>
                      <span className="text-ink-muted">checked by the server</span>
                    </>
                  )}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={saving || !panelOk}
                    data-testid="admin-save-denomination-status"
                  >
                    {saving ? "Saving" : "Save record"}
                  </Button>
                </div>
                {errors.length > 0 && (
                  <ul className="mt-2 space-y-1" data-testid="admin-denomination-errors">
                    {errors.slice(0, 3).map((finding, index) => (
                      <li
                        key={`${finding.column}-${finding.rule}-${index}`}
                        className="flex items-start gap-2 text-meta leading-snug text-punch-ink"
                      >
                        <AlertTriangle
                          aria-hidden="true"
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                        />
                        <button
                          type="button"
                          onClick={() => focusFinding(finding)}
                          className="inline-flex min-h-[44px] items-start py-1 text-left underline-offset-2 hover:underline focus-visible:underline"
                        >
                          <span className="font-medium">{finding.column}:</span> {finding.message}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {errors.length > 3 && (
                  <details className="mt-2">
                    <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-meta text-ink-soft underline-offset-2 hover:underline">
                      Show all {errors.length} errors
                    </summary>
                    <ul className="mt-2 space-y-1" data-testid="admin-denomination-errors-more">
                      {errors.slice(3).map((finding, index) => (
                        <li
                          key={`${finding.column}-${finding.rule}-${index}-more`}
                          className="flex items-start gap-2 text-meta leading-snug text-punch-ink"
                        >
                          <AlertTriangle
                            aria-hidden="true"
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            strokeWidth={1.75}
                          />
                          <button
                            type="button"
                            onClick={() => focusFinding(finding)}
                            className="inline-flex min-h-[44px] items-start py-1 text-left underline-offset-2 hover:underline focus-visible:underline"
                          >
                            <span className="font-medium">{finding.column}:</span>{" "}
                            {finding.message}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <p className="meta text-ink-muted">
                  Grouped by topic. {filteredQuestions.length} of {modeQuestions.length} shown.
                </p>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    className="meta inline-flex min-h-[44px] items-center rounded-card border border-rule px-2.5 py-1 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
                    onClick={() =>
                      document
                        .querySelectorAll<HTMLDetailsElement>("details[data-question-group]")
                        .forEach((node) => {
                          node.open = true;
                        })
                    }
                  >
                    Expand all
                  </button>
                  <button
                    type="button"
                    className="meta inline-flex min-h-[44px] items-center rounded-card border border-rule px-2.5 py-1 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
                    onClick={() =>
                      document
                        .querySelectorAll<HTMLDetailsElement>("details[data-question-group]")
                        .forEach((node) => {
                          node.open = false;
                        })
                    }
                  >
                    Collapse all
                  </button>
                </span>
              </div>

              <div className="mt-3 space-y-3">
                {questionGroups.map((group, groupIndex) => {
                  const answeredCount = group.questions.filter(
                    (question) => isRecorded(answers[question.id]),
                  ).length;
                  const categoryLabel = QUIZ_CATEGORY_SHORT_LABELS[group.code] ?? group.code;
                  return (
                    <details
                      key={group.code}
                      data-question-group
                      ref={(node) => {
                        // Uncontrolled: set the first paint only, so a keystroke
                        // while editing does not reopen a group the reader closed.
                        if (node !== null && node.dataset.initialized !== "1") {
                          node.dataset.initialized = "1";
                          node.open = groupIndex === 0 || !openGroupsByDefault;
                        }
                      }}
                      className="group card overflow-hidden"
                    >
                      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-3 px-4 py-3">
                        <ChevronDown
                          aria-hidden
                          className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
                          strokeWidth={1.75}
                        />
                        <span className="min-w-0 flex-1 text-control font-semibold text-ink">
                          {categoryLabel}
                        </span>
                        <span className="meta shrink-0 text-ink-muted">
                          {answeredCount} of {group.questions.length} recorded
                        </span>
                      </summary>
                      <ul className="space-y-3 border-t border-rule p-4">
                        {group.questions.map((question) => {
                  const answer = answers[question.id];
                  const cell = answer?.answer_text ?? "";
                  const silenceKind = silenceKindOf(answer);
                  const stanceValue =
                    cell !== ""
                      ? cell
                      : silenceKind === "apathetic"
                        ? SILENCE_APATHETIC
                        : silenceKind === "hostile"
                          ? SILENCE_HOSTILE
                          : "";
                  const option = cell === "" ? undefined : primaryOption(question, cell);
                  const scores = option === undefined ? undefined : detail.scoring[option.id];
                  const rowFailed = errors.some((finding) =>
                    finding.column.startsWith(`${question.id}_`),
                  );
                  return (
                    <li
                      key={question.id}
                      className={`border-t border-rule pt-4 first:border-t-0 first:pt-0 ${
                        rowFailed ? "border-l-2 border-punch-ink pl-3" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="num text-meta text-ink-muted">{question.id}</span>
                        <span className="flex items-center gap-1.5">
                          <span className="text-micro text-ink-muted">
                            {question.category_code ?? ""}
                          </span>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="min-w-[44px]"
                            aria-label={`Sources for ${question.id}`}
                            onClick={() => {
                              setDialogSourcesDirty(false);
                              setSourcesFor(question.id);
                            }}
                          >
                            <BookOpen aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                            <span className="hidden sm:inline">Sources</span>
                          </Button>
                        </span>
                      </div>
                      <p className="mt-1 text-control leading-snug font-semibold text-ink">
                        {question.full_text}
                      </p>

                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label
                            className={FIELD_LABEL}
                            htmlFor={`answer-${question.id}`}
                          >
                            Answer or silence
                          </label>
                          <select
                            id={`answer-${question.id}`}
                            className={FIELD_INPUT}
                            value={stanceValue}
                            onChange={(event) => {
                              const value = event.target.value;
                              if (value === "") {
                                setAnswer(question.id, {
                                  answer_text: "",
                                  certainty: "",
                                  tolerance: "",
                                });
                              } else if (value === SILENCE_APATHETIC) {
                                setAnswer(question.id, {
                                  answer_text: "",
                                  certainty: "Not Sure",
                                  tolerance: "Discerning",
                                });
                              } else if (value === SILENCE_HOSTILE) {
                                setAnswer(question.id, {
                                  answer_text: "",
                                  certainty: "Certain",
                                  tolerance: "Opposed",
                                });
                              } else {
                                setAnswer(question.id, { answer_text: value });
                              }
                            }}
                          >
                            <option value="">&mdash; unanswered &mdash;</option>
                            <option value={SILENCE_APATHETIC}>
                              Silent &mdash; not addressed (Not Sure &middot; Discerning)
                            </option>
                            <option value={SILENCE_HOSTILE}>
                              Silent &mdash; opposed to the question (Certain &middot; Opposed)
                            </option>
                            {question.options.map((candidate) => (
                              <option key={candidate.id} value={candidate.answer_text}>
                                {candidate.answer_text}
                              </option>
                            ))}
                          </select>
                          {silenceKind !== null && (
                            <p className="mt-1.5 text-meta leading-snug text-ink-muted">
                              Recorded as a{" "}
                              {silenceKind === "hostile" ? "hostile" : "not-addressed"} silence:
                              no accepted answer, with the labels fixed to this pair. Add a
                              source under Sources to explain why the tradition is silent.
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            className={FIELD_LABEL}
                            htmlFor={`certainty-${question.id}`}
                          >
                            Certainty
                          </label>
                          <select
                            id={`certainty-${question.id}`}
                            className={FIELD_INPUT}
                            value={answer?.certainty ?? ""}
                            onChange={(event) =>
                              setAnswer(question.id, { certainty: event.target.value })
                            }
                          >
                            <option value="">&mdash;</option>
                            {CERTAINTY_LABELS.map((label) => (
                              <option key={label} value={label}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            className={FIELD_LABEL}
                            htmlFor={`tolerance-${question.id}`}
                          >
                            Importance
                          </label>
                          <select
                            id={`tolerance-${question.id}`}
                            className={FIELD_INPUT}
                            value={answer?.tolerance ?? ""}
                            onChange={(event) =>
                              setAnswer(question.id, { tolerance: event.target.value })
                            }
                          >
                            <option value="">&mdash;</option>
                            {TOLERANCE_LABELS.map((label) => (
                              <option key={label} value={label}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {option !== undefined && (
                        <details className="mt-3 border-t border-rule pt-2">
                          <summary className="meta inline-flex min-h-[44px] cursor-pointer items-center text-ink-muted">
                            Axis scores for this option
                          </summary>
                          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-3">
                            {detail.axis_keys.map((key) => (
                              <div key={key} className="flex items-baseline justify-between gap-2">
                                <dt className="text-micro text-ink-muted">
                                  {key.replaceAll("_", " ")}
                                </dt>
                                <dd className="num text-meta text-ink">
                                  {scores?.[key] ?? "—"}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                    </li>
                        );
                      })}
                      </ul>
                    </details>
                  );
                })}
              </div>
            </section>

            <div className="sticky bottom-0 z-30 mt-8 border-t border-rule bg-paper/95 py-3 backdrop-blur">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || !panelOk}
                  data-testid="admin-save-denomination-bottom"
                >
                  {saving ? "Saving" : "Save record"}
                </Button>
                <p className="text-meta text-ink-muted" aria-busy={saving}>
                  One batch write: the record, its answers and its selected options commit together.
                </p>
              </div>
              {error !== null && (
                <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
                  {error}
                </p>
              )}
            </div>
          </form>
        </Container>
      </main>

      {sourcesFor !== null && (
        <Dialog
          open
          onClose={closeSourcesDialog}
          eyebrow="Sources"
          title={`Sources for ${sourcesFor}`}
          footer={
            <Button variant="secondary" onClick={closeSourcesDialog}>
              Close
            </Button>
          }
        >
          <SourcesPanel
            code={code}
            tableName="denomination_answers"
            rowId={`${detail.denomination.id}|${sourcesFor}`}
            onLock={onLock}
            fields={[{ value: "answer", label: "Answer" }]}
            defaultField="answer"
            onDirtyChange={setDialogSourcesDirty}
          />
        </Dialog>
      )}
    </>
  );
}
