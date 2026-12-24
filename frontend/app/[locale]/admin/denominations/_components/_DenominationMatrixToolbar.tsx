"use client";
import type { MatrixFilter, MatrixFilterMode } from "../_api";
import { FIELD_INPUT, FIELD_LABEL, MODES } from "./_denominationMatrixPageModel";
export function DenominationMatrixToolbar({
  filter,
  families,
  categories,
  nameDraft,
  textDraft,
  onNameDraft,
  onTextDraft,
  onUpdateFilter,
}: {
  filter: MatrixFilter;
  families: string[];
  categories: string[];
  nameDraft: string;
  textDraft: string;
  onNameDraft: (value: string) => void;
  onTextDraft: (value: string) => void;
  onUpdateFilter: (patch: Partial<MatrixFilter>) => void;
}) {
  return (
    <div className="card mt-4 p-4">
      <div className="grid gap-4 md:grid-cols-2">
        <fieldset>
          <legend className="text-control font-semibold text-ink">Rows</legend>
          <div className="mt-2 grid gap-3">
            <label className="flex min-h-[44px] items-center gap-2 text-meta text-ink">
              <input
                type="checkbox"
                checked={filter.active}
                onChange={(event) => onUpdateFilter({ active: event.target.checked })}
                className="h-4 w-4 accent-cerulean-900"
              />
              Active only
            </label>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-family">
                Family
              </label>
              <select
                id="matrix-family"
                className={FIELD_INPUT}
                value={filter.family}
                onChange={(event) => onUpdateFilter({ family: event.target.value })}
              >
                <option value="">All families</option>
                {families.map((family) => (
                  <option key={family} value={family}>
                    {family}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-name">
                Name contains
              </label>
              <input
                id="matrix-name"
                className={FIELD_INPUT}
                value={nameDraft}
                onChange={(event) => onNameDraft(event.target.value)}
                onBlur={() => {
                  if (nameDraft !== filter.name) onUpdateFilter({ name: nameDraft.trim() });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onUpdateFilter({ name: nameDraft.trim() });
                  }
                }}
              />
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-control font-semibold text-ink">Columns</legend>
          <div className="mt-2 grid gap-3">
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-mode">
                Mode
              </label>
              <select
                id="matrix-mode"
                className={FIELD_INPUT}
                value={filter.mode}
                onChange={(event) =>
                  onUpdateFilter({ mode: event.target.value as MatrixFilterMode })
                }
              >
                {MODES.map((mode) => (
                  <option key={mode.value} value={mode.value}>
                    {mode.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-category">
                Category
              </label>
              <select
                id="matrix-category"
                className={FIELD_INPUT}
                value={filter.category}
                onChange={(event) => onUpdateFilter({ category: event.target.value })}
              >
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-text">
                Question text contains
              </label>
              <input
                id="matrix-text"
                className={FIELD_INPUT}
                value={textDraft}
                onChange={(event) => onTextDraft(event.target.value)}
                onBlur={() => {
                  if (textDraft !== filter.qtext) onUpdateFilter({ qtext: textDraft.trim() });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onUpdateFilter({ qtext: textDraft.trim() });
                  }
                }}
              />
            </div>
          </div>
        </fieldset>
      </div>
      {filter.denomination !== "" && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-meta text-ink-muted">
          Pinned to {filter.denomination}
          <button
            type="button"
            className="underline hover:text-ink"
            onClick={() => onUpdateFilter({ denomination: "" })}
          >
            Show all denominations
          </button>
        </p>
      )}
    </div>
  );
}
