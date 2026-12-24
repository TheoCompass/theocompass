"use client";
import type { ReactNode } from "react";
import { SourcesPanel } from "../../questions/_components/_SourcesPanel";
import { FIELD_INPUT, FIELD_LABEL, type DraftFields } from "./_denominationEditorModel";
function LabeledField({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className={FIELD_LABEL} htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}
export function DenominationRecordFields({
  code,
  rowId,
  families,
  fields,
  onFieldsChange,
  onLock,
  onSourcesDirty,
}: {
  code: string;
  rowId: string;
  families: string[];
  fields: DraftFields;
  onFieldsChange: (patch: Partial<DraftFields>) => void;
  onLock: () => void;
  onSourcesDirty: (dirty: boolean) => void;
}) {
  return (
    <>
      <section aria-labelledby="record-heading" className="scroll-mt-28">
        <h2 id="record-heading" className="text-control font-semibold text-ink">
          Record
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <LabeledField id="field-name" label="Name" className="md:col-span-2">
            <input
              id="field-name"
              className={FIELD_INPUT}
              value={fields.name}
              onChange={(event) => onFieldsChange({ name: event.target.value })}
            />
          </LabeledField>

          <LabeledField id="field-family" label="Family">
            <select
              id="field-family"
              className={FIELD_INPUT}
              value={fields.family}
              onChange={(event) => onFieldsChange({ family: event.target.value })}
            >
              {families.map((family) => (
                <option key={family} value={family}>
                  {family}
                </option>
              ))}
            </select>
          </LabeledField>

          <LabeledField id="field-members" label="Estimated members (global)">
            <input
              id="field-members"
              className={FIELD_INPUT}
              inputMode="numeric"
              value={fields.est_members_global}
              onChange={(event) => onFieldsChange({ est_members_global: event.target.value })}
            />
          </LabeledField>

          <LabeledField id="field-founded" label="Founded">
            <input
              id="field-founded"
              className={FIELD_INPUT}
              value={fields.founded_year}
              onChange={(event) => onFieldsChange({ founded_year: event.target.value })}
            />
          </LabeledField>

          <LabeledField id="field-region" label="Region of origin">
            <input
              id="field-region"
              className={FIELD_INPUT}
              value={fields.region_origin}
              onChange={(event) => onFieldsChange({ region_origin: event.target.value })}
            />
          </LabeledField>

          <LabeledField
            id="field-description"
            label="Description"
            className="md:col-span-2"
          >
            <textarea
              id="field-description"
              rows={3}
              className={`${FIELD_INPUT} leading-relaxed`}
              value={fields.description}
              onChange={(event) => onFieldsChange({ description: event.target.value })}
            />
            <p className="mt-1.5 text-meta text-ink-muted">
              Required for every active record.
            </p>
          </LabeledField>

          <label className="mt-1 flex min-h-[44px] items-center gap-2 text-control text-ink">
            <input
              type="checkbox"
              checked={fields.is_active}
              onChange={(event) => onFieldsChange({ is_active: event.target.checked })}
              className="h-4 w-4 accent-cerulean-900"
            />
            Active
          </label>
        </div>
      </section>

      <details className="mt-4">
        <summary className="meta inline-flex min-h-[44px] cursor-pointer items-center text-ink-muted">
          Record sources
        </summary>
        <div className="mt-2">
          <SourcesPanel
            code={code}
            tableName="denominations"
            rowId={rowId}
            onLock={onLock}
            onDirtyChange={onSourcesDirty}
          />
        </div>
      </details>
    </>
  );
}
