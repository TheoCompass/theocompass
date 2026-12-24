"use client";
import { useMemo, useState } from "react";
import { useRouter } from "../../../../../i18n/navigation";
import { Info } from "lucide-react";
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
} from "./_ScoringMatrix";
import { SourcesPanel } from "./_SourcesPanel";
import { useUnsavedChanges } from "../../_components/_useUnsavedChanges";
import { MetadataSection } from "./question-editor-fields";
import { QuestionSaveSummary } from "./question-editor-findings";
import {
  fieldsFrom,
  focusFinding,
  optionsFrom,
  orderValue,
  snapshotOf,
  type DraftFields,
  type OptionDraft,
} from "./question-editor-model";
import { OptionsSection } from "./question-editor-options";
export function QuestionEditor({
  code,
  initial,
  categories,
  onLock,
  mode = "edit",
  backHref,
}: {
  code: string;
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
  const [hidden, setHidden] = useState<ScoringVector | null>(
    () => initial?.hidden_dimensions ?? null,
  );
  const initialSnapshot = useMemo(
    () => snapshotOf(fieldsFrom(initial), optionsFrom(initial)),
    [initial],
  );
  const [savedSnapshot, setSavedSnapshot] = useState(initialSnapshot);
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
  function clearServerVerdict(): void {
    setServerErrors([]);
    setServerWarnings([]);
  }
  function updateFields(patch: Partial<DraftFields>) {
    clearServerVerdict();
    setFields((current) => ({ ...current, ...patch }));
  }
  function updateOption(key: string, patch: Partial<OptionDraft>) {
    clearServerVerdict();
    setOptions((current) =>
      current.map((option) => (option.key === key ? { ...option, ...patch } : option)),
    );
  }
  function addOption() {
    clearServerVerdict();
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
    clearServerVerdict();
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
    clearServerVerdict();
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
            <MetadataSection
              fields={fields}
              categoryOptions={categoryOptions}
              readOnly={readOnly}
              onFieldChange={updateFields}
            />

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

            <QuestionSaveSummary
              optionCount={options.length}
              errors={errors}
              warnings={warnings}
              savedAt={savedAt}
              onSelect={(finding) => focusFinding(finding, options)}
            />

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
                    clearServerVerdict();
                    setHidden(vector);
                  }}
                  onLock={onLock}
                  onDirtyChange={setHiddenScoringDirty}
                />
              )}
            </section>

            <OptionsSection
              code={code}
              questionId={initial?.id ?? null}
              options={options}
              readOnly={readOnly}
              onOptionChange={updateOption}
              onAddOption={addOption}
              onRemoveOption={removeOption}
              onScoringSaved={(savedOptions) => {
                clearServerVerdict();
                setOptions((current) =>
                  current.map((option) => {
                    const saved = savedOptions.find((entry) => entry.answer_id === option.id);
                    return saved === undefined
                      ? option
                      : { ...option, scoring: saved.scoring };
                  }),
                );
              }}
              onLock={onLock}
              onDirtyChange={setScoringDirty}
            />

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
