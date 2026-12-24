"use client";
import { Button } from "../../../_components/_Button";
import { SOURCE_STRENGTH_OPTIONS, type WrittenSourceStrength } from "../../_source-refs";
import type { useCitationDraft } from "./sources-panel-draft";
import { FIELD, FIELD_LABEL } from "./sources-panel-shared";
export function AddCitationForm({
  uid,
  draft,
  saving,
  fields,
  onSubmit,
}: {
  uid: string;
  draft: ReturnType<typeof useCitationDraft>;
  saving: boolean;
  fields: Array<{ value: string; label: string }> | undefined;
  onSubmit: () => void | Promise<void>;
}) {
  const {
    citation,
    setCitation,
    description,
    setDescription,
    url,
    setUrl,
    retrievedAt,
    setRetrievedAt,
    inferred,
    strength,
    setStrength,
    fieldName,
    setFieldName,
    toggleInferred,
  } = draft;
  return (
    <>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className={FIELD_LABEL} htmlFor={`${uid}-citation`}>
            Citation text
          </label>
          <textarea
            id={`${uid}-citation`}
            rows={2}
            className={`${FIELD} leading-relaxed`}
            data-testid="admin-source-citation"
            value={citation}
            aria-required="true"
            onChange={(event) => setCitation(event.target.value)}
          />
        </div>
        <div className="md:col-span-2">
          <label className={FIELD_LABEL} htmlFor={`${uid}-description`}>
            Description (15–25 words)
          </label>
          <textarea
            id={`${uid}-description`}
            rows={2}
            className={`${FIELD} leading-relaxed`}
            data-testid="admin-source-description"
            value={description}
            aria-describedby={`${uid}-description-hint`}
            onChange={(event) => setDescription(event.target.value)}
          />
          <p id={`${uid}-description-hint`} className="mt-1 text-micro text-ink-muted">
            What this source says about this answer, or why this stance is inferred.
          </p>
        </div>
        <div className="md:col-span-2">
          <label className="flex items-start gap-2 text-control leading-snug text-ink">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              checked={inferred}
              data-testid="admin-source-inferred"
              onChange={(event) => toggleInferred(event.target.checked)}
            />
            <span>
              Inferred — no written source
              <span className="block text-meta text-ink-muted">
                The citation text states the basis; the URL stays empty.
              </span>
            </span>
          </label>
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor={`${uid}-strength`}>
            Evidence strength
          </label>
          <select
            id={`${uid}-strength`}
            className={FIELD}
            data-testid="admin-source-strength"
            value={inferred ? "inferred" : strength}
            disabled={inferred}
            aria-describedby={`${uid}-strength-hint`}
            onChange={(event) => setStrength(event.target.value as WrittenSourceStrength)}
          >
            {inferred ? (
              <option value="inferred">Inferred — no written source</option>
            ) : (
              SOURCE_STRENGTH_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))
            )}
          </select>
          <p id={`${uid}-strength-hint`} className="mt-1 text-micro text-ink-muted">
            {inferred
              ? "Inferred provenance is recorded separately and does not cap certainty."
              : "Evidence strength is recorded separately and does not cap certainty (§3.3)."}
          </p>
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor={`${uid}-url`}>
            URL
          </label>
          <input
            id={`${uid}-url`}
            type="url"
            inputMode="url"
            placeholder={inferred ? "Not used for an inferred basis" : "https://"}
            className={FIELD}
            value={inferred ? "" : url}
            disabled={inferred}
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor={`${uid}-retrieved`}>
            Retrieved
          </label>
          <input
            id={`${uid}-retrieved`}
            type="date"
            className={FIELD}
            value={retrievedAt}
            onChange={(event) => setRetrievedAt(event.target.value)}
          />
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor={`${uid}-field`}>
            Field{fields === undefined ? " (optional)" : ""}
          </label>
          {fields === undefined ? (
            <input
              id={`${uid}-field`}
              type="text"
              placeholder="e.g. full_text"
              className={FIELD}
              value={fieldName}
              onChange={(event) => setFieldName(event.target.value)}
            />
          ) : (
            <select
              id={`${uid}-field`}
              className={FIELD}
              value={fieldName}
              onChange={(event) => setFieldName(event.target.value)}
            >
              <option value="">General</option>
              {fields.map((field) => (
                <option key={field.value} value={field.value}>
                  {field.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="mt-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void onSubmit()}
          disabled={saving}
          data-testid="admin-source-submit"
        >
          {saving ? "Adding" : "Add source"}
        </Button>
      </div>
    </>
  );
}
