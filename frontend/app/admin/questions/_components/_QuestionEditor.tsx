"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Info, Plus, Trash2 } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode } from "../../../../lib/mod-code";
import { filledAxisCount, MODE_FLAGS, validateQuestion } from "../../../../../shared/rules/index.js";
import {
  CODE_REFUSED,
  RuleErrors,
  createQuestion,
  saveQuestion,
  type QuestionRecordView,
  type RuleFinding,
  type SaveQuestionPayload,
} from "../_api";

/**
 * The single-question editor, shared by the create page and the edit page.
 *
 * Two sections: the metadata fields, then the answer options. The 12-axis
 * scoring vectors are shown but not editable — slice 3 owns them — so each
 * option carries a read-only `12 axes, N filled` preview and the save never
 * sends a scoring value.
 *
 * Validation is the shared/rules module the worker imports. It runs on every
 * change here and again inside the worker before the one batch write, so "ok"
 * means the same thing in both places. Warnings are first-class: the save is
 * allowed with them, they are never turned into a 422, and the panel lists them
 * next to the errors instead of hiding them behind a disclosure.
 */

const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
const FIELD_LABEL = "meta block";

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

function orderValue(value: string): number | null {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function QuestionEditor({
  code,
  initial,
  categories,
  onLock,
}: {
  code: string;
  /** Null on the create page; the record on the edit page. */
  initial: QuestionRecordView | null;
  categories: string[];
  onLock: () => void;
}) {
  const router = useRouter();
  const [fields, setFields] = useState<DraftFields>(() => fieldsFrom(initial));
  const [options, setOptions] = useState<OptionDraft[]>(() => optionsFrom(initial));
  const [nextKey, setNextKey] = useState(0);
  const [serverErrors, setServerErrors] = useState<RuleFinding[]>([]);
  const [serverWarnings, setServerWarnings] = useState<RuleFinding[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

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
        key: `new-${nextKey}`,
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
        router.push(`/admin/questions/${encodeURIComponent(saved.record.id)}`);
        return;
      }
      setFields(fieldsFrom(saved.record));
      setOptions(optionsFrom(saved.record));
    } catch (caught) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
        setServerWarnings(caught.warnings);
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

  const axisTotal = 12;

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
              title={initial === null ? "New question" : "Edit question"}
              lede={
                initial === null
                  ? "A question needs its text, a known category and at least two options. It is saved as a draft until slice 3 fills its scoring vectors."
                  : "Edit the text, the mode flags and the options. The 12-axis scoring vectors are read-only here; slice 3 owns them."
              }
              trailing={initial?.id}
            />
            <Link
              href="/admin/questions"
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
            <section aria-labelledby="metadata-heading">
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
                    className={`${FIELD_INPUT} leading-relaxed`}
                    value={fields.full_text}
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
                    onChange={(event) =>
                      updateFields({ display_order_deep: event.target.value })
                    }
                  />
                </div>

                <div className="md:col-span-2">
                  <p className={FIELD_LABEL}>Modes</p>
                  <div className="mt-1 flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 text-control text-ink">
                      <input
                        type="checkbox"
                        checked={fields.include_quick}
                        onChange={(event) =>
                          updateFields({ include_quick: event.target.checked })
                        }
                        className="h-4 w-4 accent-cerulean-900"
                      />
                      Quick
                    </label>
                    <label className="flex items-center gap-2 text-control text-ink">
                      <input
                        type="checkbox"
                        checked={fields.include_standard}
                        onChange={(event) =>
                          updateFields({ include_standard: event.target.checked })
                        }
                        className="h-4 w-4 accent-cerulean-900"
                      />
                      Standard
                    </label>
                    <label className="flex items-center gap-2 text-control text-ink">
                      <input
                        type="checkbox"
                        checked={fields.include_deep}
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

            <div
              className={`card sticky top-0 z-10 mt-6 p-3 ${panelOk ? "" : "border-punch-ink"}`}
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
                <ul className="mt-2 space-y-1">
                  {errors.slice(0, 3).map((finding, index) => (
                    <li
                      key={`error-${finding.column}-${finding.rule}-${index}`}
                      data-severity="error"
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
                    <li className="text-meta text-ink-muted">and {errors.length - 3} more</li>
                  )}
                </ul>
              )}

              {warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {warnings.map((finding, index) => (
                    <li
                      key={`warning-${finding.column}-${finding.rule}-${index}`}
                      data-severity="warning"
                      className="flex items-start gap-2 text-meta leading-snug text-ink-muted"
                    >
                      <Info
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>
                        <span className="font-medium">{finding.column}:</span> {finding.message}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <section aria-labelledby="options-heading" className="mt-10">
              <h2 id="options-heading" className="text-control font-semibold text-ink">
                Options
              </h2>
              <p className="mt-1 text-meta leading-snug text-ink-muted">
                At least two options are required. Options keep their id order — the schema has
                no display_order column, so there is no reordering here.
              </p>

              <div className="card mt-4 overflow-x-auto p-0">
                <table className="w-full min-w-[64rem] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-rule">
                      <th scope="col" className="meta px-3 py-2.5 font-normal">
                        Answer text
                      </th>
                      <th scope="col" className="meta px-3 py-2.5 font-normal">
                        Theological label
                      </th>
                      <th scope="col" className="meta px-3 py-2.5 font-normal">
                        Description
                      </th>
                      <th scope="col" className="meta px-3 py-2.5 font-normal">
                        Scoring
                      </th>
                      <th scope="col" className="meta px-3 py-2.5 text-right font-normal">
                        Remove
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {options.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-meta text-ink-muted">
                          No options yet. Add at least two before saving.
                        </td>
                      </tr>
                    )}
                    {options.map((option, index) => (
                      <tr key={option.key} className="border-b border-rule last:border-b-0">
                        <td className="px-3 py-2.5 align-top">
                          <label className="sr-only" htmlFor={`option-text-${option.key}`}>
                            Option {index + 1} answer text
                          </label>
                          <input
                            id={`option-text-${option.key}`}
                            className={FIELD_INPUT}
                            value={option.answer_text}
                            onChange={(event) =>
                              updateOption(option.key, { answer_text: event.target.value })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <label className="sr-only" htmlFor={`option-label-${option.key}`}>
                            Option {index + 1} theological label
                          </label>
                          <input
                            id={`option-label-${option.key}`}
                            className={FIELD_INPUT}
                            value={option.theological_label}
                            onChange={(event) =>
                              updateOption(option.key, { theological_label: event.target.value })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <label className="sr-only" htmlFor={`option-description-${option.key}`}>
                            Option {index + 1} description
                          </label>
                          <textarea
                            id={`option-description-${option.key}`}
                            rows={2}
                            className={`${FIELD_INPUT} leading-relaxed`}
                            value={option.description}
                            onChange={(event) =>
                              updateOption(option.key, { description: event.target.value })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <span className="num text-meta text-ink-soft">
                            {axisTotal} axes, {filledAxisCount(option.scoring)} filled
                          </span>
                          <span className="mt-1 block text-micro text-ink-muted">
                            edited in slice 3
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right align-top">
                          <Button
                            variant="ghost"
                            tone="danger"
                            size="sm"
                            icon={Trash2}
                            onClick={() => removeOption(option.key)}
                          >
                            Remove
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3">
                <Button variant="secondary" size="sm" icon={Plus} onClick={addOption}>
                  Add option
                </Button>
              </div>
            </section>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={saving || !panelOk}>
                {saving ? "Saving" : initial === null ? "Create question" : "Save question"}
              </Button>
              <p className="text-meta text-ink-muted" aria-busy={saving}>
                One batch write: the question and its options commit together. Scoring vectors
                are inserted at 0 and stay in the slice 3 work queue.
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
