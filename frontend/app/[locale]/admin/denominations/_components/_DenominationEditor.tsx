"use client";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Breadcrumbs } from "../../../_components/_Breadcrumbs";
import { Button } from "../../../_components/_Button";
import { Dialog } from "../../../_components/_Dialog";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { EditorJumpNav } from "../../_components/_EditorJumpNav";
import { EditorSaveBar } from "../../_components/_EditorSaveBar";
import { QUIZ_CATEGORY_SHORT_LABELS } from "../../../christian-denominations/_constants";
import type { DenominationDetail } from "../_api";
import { SourcesPanel } from "../../questions/_components/_SourcesPanel";
import { isRecorded } from "./_denominationEditorModel";
import { DenominationAnswersControls } from "./_DenominationAnswersControls";
import { DenominationQuestionRow } from "./_DenominationQuestionRow";
import { DenominationRecordFields } from "./_DenominationRecordFields";
import { useDenominationEditor } from "./_useDenominationEditor";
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
  tabs?: ReactNode;
  backHref?: string;
}) {
  const editor = useDenominationEditor({ detail, code, onLock });
  const {
    fields,
    answers,
    mode,
    setMode,
    search,
    setSearch,
    category,
    setCategory,
    onlyUnanswered,
    setOnlyUnanswered,
    saving,
    error,
    savedAt,
    serverValidation,
    sourcesFor,
    setSourcesDirty,
    setDialogSourcesDirty,
    dirty,
    panelOk,
    errors,
    answeredCount,
    silenceCount,
    modeCounts,
    categories,
    filteredQuestions,
    modeQuestions,
    questionGroups,
    openSources,
    closeSourcesDialog,
    updateFields,
    setAnswer,
    save,
    focusFinding,
  } = editor;
  const openGroupsByDefault = filteredQuestions.length > 40;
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
            <DenominationRecordFields
              code={code}
              rowId={detail.denomination.id}
              families={detail.families}
              fields={fields}
              onFieldsChange={updateFields}
              onLock={onLock}
              onSourcesDirty={setSourcesDirty}
            />

            <section aria-labelledby="answers-heading" className="mt-10 scroll-mt-28">
              <DenominationAnswersControls
                mode={mode}
                onModeChange={setMode}
                modeCounts={modeCounts}
                search={search}
                onSearchChange={setSearch}
                category={category}
                onCategoryChange={setCategory}
                categories={categories}
                onlyUnanswered={onlyUnanswered}
                onOnlyUnansweredChange={setOnlyUnanswered}
                answeredCount={answeredCount}
                silenceCount={silenceCount}
                shownCount={filteredQuestions.length}
                modeCount={modeQuestions.length}
                savedAt={savedAt}
                serverValidation={serverValidation}
                saving={saving}
                panelOk={panelOk}
                errors={errors}
                onFocusFinding={focusFinding}
              />

              <div className="mt-3 space-y-3">
                {questionGroups.map((group, groupIndex) => {
                  const recorded = group.questions.filter((question) =>
                    isRecorded(answers[question.id]),
                  ).length;
                  const categoryLabel = QUIZ_CATEGORY_SHORT_LABELS[group.code] ?? group.code;
                  return (
                    <details
                      key={group.code}
                      data-question-group
                      ref={(node) => {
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
                          {recorded} of {group.questions.length} recorded
                        </span>
                      </summary>
                      <ul className="space-y-3 border-t border-rule p-4">
                        {group.questions.map((question) => (
                          <DenominationQuestionRow
                            key={question.id}
                            question={question}
                            answer={answers[question.id]}
                            errors={errors}
                            axisKeys={detail.axis_keys}
                            scoring={detail.scoring}
                            onAnswer={setAnswer}
                            onOpenSources={openSources}
                          />
                        ))}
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
