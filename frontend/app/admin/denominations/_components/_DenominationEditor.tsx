"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode } from "../../../../lib/mod-code";
import { CERTAINTY_LABELS, TOLERANCE_LABELS } from "../../../../../shared/rules/labels.js";
import { validateDenomination } from "../../../../../shared/rules/index.js";
import {
  CODE_REFUSED,
  RuleErrors,
  saveDenomination,
  type AnswerOptionView,
  type AnswerView,
  type DenominationDetail,
  type DenominationError,
  type QuestionView,
  type ValidationSummary,
} from "../_api";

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

type Mode = "quick" | "standard" | "deep";

const MODES: Array<{ value: Mode; label: string }> = [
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

export function DenominationEditor({
  detail,
  code,
  onLock,
}: {
  detail: DenominationDetail["data"];
  code: string;
  onLock: () => void;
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
  const [mode, setMode] = useState<Mode>("quick");
  const [serverErrors, setServerErrors] = useState<DenominationError[]>([]);
  const [serverValidation, setServerValidation] = useState<ValidationSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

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
      Object.values(answers).filter((answer) => answer.answer_text.trim() !== "").length,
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

  const visibleQuestions = useMemo(
    () =>
      [...detail.questions]
        .filter((question) => question.modes[mode])
        .sort((left, right) => {
          const leftOrder = left.display_order[mode] ?? Number.MAX_SAFE_INTEGER;
          const rightOrder = right.display_order[mode] ?? Number.MAX_SAFE_INTEGER;
          return leftOrder - rightOrder || left.id.localeCompare(right.id);
        }),
    [detail.questions, mode],
  );

  const errors = serverErrors.length > 0 ? serverErrors : validation.errors;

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
      if (next.answer_text.trim() === "") {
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
      setServerValidation(saved.validation);
      setSavedAt(new Date().toISOString());
    } catch (caught) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
      } else {
        const message = caught instanceof Error ? caught.message : "The save failed.";
        if (message === CODE_REFUSED) {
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
      <ModHeader unlocked onLock={onLock} />
      <main className="py-10 md:py-12">
        <Container width="reading">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <SectionIntro
              level={1}
              size="heading"
              eyebrow="Moderator"
              title={fields.name === "" ? detail.denomination.id : fields.name}
              lede="Edit the record and its answers. The mode chips filter which questions are on screen; the record itself is per question."
              trailing={detail.denomination.id}
            />
            <Link
              href="/admin/denominations"
              className="text-control font-medium text-ink-soft underline-offset-2 hover:text-accent-deep hover:underline"
            >
              Back to list
            </Link>
          </div>

          <form
            className="mt-8"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <section aria-labelledby="record-heading">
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
                    Founded year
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
                    Required while the record is active — the same rule the CSV export enforces.
                  </p>
                </div>

                <label className="mt-1 flex items-center gap-2 text-control text-ink">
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

            <section aria-labelledby="answers-heading" className="mt-10">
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
                        className={`meta rounded-card border px-2.5 py-1 transition-colors ${
                          active
                            ? "border-cerulean-900 bg-cerulean-900 text-paper"
                            : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className={`card sticky top-0 z-10 mt-4 p-3 ${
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
                  <span className="num">{visibleQuestions.length}</span>
                  <span>shown</span>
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
                      <span className="text-ink-muted">checked by the worker</span>
                    </>
                  )}
                </p>
                {errors.length > 0 && (
                  <ul className="mt-2 space-y-1">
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
                        <span>
                          <span className="font-medium">{finding.column}:</span> {finding.message}
                        </span>
                      </li>
                    ))}
                    {errors.length > 3 && (
                      <li className="text-meta text-ink-muted">
                        and {errors.length - 3} more
                      </li>
                    )}
                  </ul>
                )}
              </div>

              <ul className="mt-4 space-y-3">
                {visibleQuestions.map((question) => {
                  const answer = answers[question.id];
                  const cell = answer?.answer_text ?? "";
                  const option = cell === "" ? undefined : primaryOption(question, cell);
                  const scores = option === undefined ? undefined : detail.scoring[option.id];
                  const rowFailed = errors.some((finding) =>
                    finding.column.startsWith(`${question.id}_`),
                  );
                  return (
                    <li
                      key={question.id}
                      className={`card p-4 ${rowFailed ? "border-punch-ink" : ""}`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span className="num text-meta text-ink-muted">{question.id}</span>
                        <span className="text-micro text-ink-muted">
                          {question.category_code ?? ""}
                        </span>
                      </div>
                      <p className="mt-1 text-control leading-snug font-semibold text-ink">
                        {question.full_text}
                      </p>

                      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                        <div>
                          <label
                            className={FIELD_LABEL}
                            htmlFor={`answer-${question.id}`}
                          >
                            Answer
                          </label>
                          <select
                            id={`answer-${question.id}`}
                            className={FIELD_INPUT}
                            value={cell}
                            onChange={(event) =>
                              setAnswer(question.id, { answer_text: event.target.value })
                            }
                          >
                            <option value="">&mdash; no answer &mdash;</option>
                            {question.options.map((candidate) => (
                              <option key={candidate.id} value={candidate.answer_text}>
                                {candidate.answer_text}
                              </option>
                            ))}
                          </select>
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
                            Tolerance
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
                          <summary className="meta cursor-pointer text-ink-muted">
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
            </section>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={saving || !panelOk}>
                {saving ? "Saving" : "Save record"}
              </Button>
              <p className="text-meta text-ink-muted" aria-busy={saving}>
                One batch write: the record, its answers and its selected options commit together.
              </p>
            </div>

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
