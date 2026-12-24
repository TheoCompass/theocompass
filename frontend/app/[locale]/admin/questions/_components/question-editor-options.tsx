"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../../_components/_Button";
import type { ScoringVector } from "../_api";
import { ScoringMatrix } from "./_ScoringMatrix";
import { AutoGrowTextarea, FIELD_LABEL } from "./question-editor-fields";
import type { OptionDraft } from "./question-editor-model";
function OptionCard({
  option,
  index,
  readOnly,
  onChange,
  onRemove,
}: {
  option: OptionDraft;
  index: number;
  readOnly: boolean;
  onChange: (patch: Partial<OptionDraft>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="meta">Option {index + 1}</p>
        {!readOnly && (
          <Button variant="ghost" tone="danger" size="sm" icon={Trash2} onClick={onRemove}>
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
            onChange={(event) => onChange({ answer_text: event.target.value })}
          />
        </label>

        <label className="min-w-0">
          <span className={FIELD_LABEL + " mb-1.5"}>Theological label</span>
          <AutoGrowTextarea
            id={"option-label-" + option.key}
            value={option.theological_label}
            readOnly={readOnly}
            onChange={(event) => onChange({ theological_label: event.target.value })}
          />
        </label>

        <label className="min-w-0 lg:col-span-2">
          <span className={FIELD_LABEL + " mb-1.5"}>Description</span>
          <AutoGrowTextarea
            id={"option-description-" + option.key}
            value={option.description}
            readOnly={readOnly}
            onChange={(event) => onChange({ description: event.target.value })}
            className="leading-relaxed"
          />
        </label>
      </div>
    </div>
  );
}
export function OptionsSection({
  code,
  questionId,
  options,
  readOnly,
  onOptionChange,
  onAddOption,
  onRemoveOption,
  onScoringSaved,
  onLock,
  onDirtyChange,
}: {
  code: string;
  questionId: string | null;
  options: OptionDraft[];
  readOnly: boolean;
  onOptionChange: (key: string, patch: Partial<OptionDraft>) => void;
  onAddOption: () => void;
  onRemoveOption: (key: string) => void;
  onScoringSaved: (
    savedOptions: Array<{ answer_id: string; answer_text: string; scoring: ScoringVector }>,
  ) => void;
  onLock: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  return (
    <section aria-labelledby="options-heading" className="mt-10 scroll-mt-28">
      <h2 id="options-heading" tabIndex={-1} className="text-control font-semibold text-ink">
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
          <OptionCard
            key={option.key}
            option={option}
            index={index}
            readOnly={readOnly}
            onChange={(patch) => onOptionChange(option.key, patch)}
            onRemove={() => onRemoveOption(option.key)}
          />
        ))}
      </div>

      {!readOnly && (
        <div className="mt-3">
          <Button variant="secondary" size="sm" icon={Plus} onClick={onAddOption}>
            Add option
          </Button>
        </div>
      )}

      {questionId === null ? (
        <p className="mt-4 text-meta text-ink-muted">
          The scoring matrix opens once the question exists &mdash; options need ids before
          their 12-axis vectors can be saved.
        </p>
      ) : (
        <div id="option-scoring-section" tabIndex={-1} className="scroll-mt-28 rounded-card">
          <ScoringMatrix
            code={code}
            questionId={questionId}
            options={options}
            readOnly={readOnly}
            onSaved={onScoringSaved}
            onLock={onLock}
            onDirtyChange={onDirtyChange}
          />
        </div>
      )}
    </section>
  );
}
