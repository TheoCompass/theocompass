"use client";
import { useEffect, useRef, type ChangeEvent } from "react";
import type { DraftFields } from "./question-editor-model";
export const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
export const FIELD_LABEL = "meta block";
export function AutoGrowTextarea({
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
const ORDER_FIELDS = [
  { id: "field-order-quick", key: "display_order_quick", label: "Quick display order" },
  { id: "field-order-standard", key: "display_order_standard", label: "Standard display order" },
  { id: "field-order-deep", key: "display_order_deep", label: "Deep display order" },
] as const;
const MODES = [
  ["include_quick", "field-mode-quick", "Quick"],
  ["include_standard", "field-mode-standard", "Standard"],
  ["include_deep", "field-mode-deep", "Deep"],
] as const;
export function MetadataSection({
  fields,
  categoryOptions,
  readOnly,
  onFieldChange,
}: {
  fields: DraftFields;
  categoryOptions: string[];
  readOnly: boolean;
  onFieldChange: (patch: Partial<DraftFields>) => void;
}) {
  function updateOrder(key: (typeof ORDER_FIELDS)[number]["key"], value: string): void {
    if (key === "display_order_quick") onFieldChange({ display_order_quick: value });
    else if (key === "display_order_standard") onFieldChange({ display_order_standard: value });
    else onFieldChange({ display_order_deep: value });
  }
  function updateMode(key: (typeof MODES)[number][0], checked: boolean): void {
    if (key === "include_quick") onFieldChange({ include_quick: checked });
    else if (key === "include_standard") onFieldChange({ include_standard: checked });
    else onFieldChange({ include_deep: checked });
  }
  return (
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
            onChange={(event) => onFieldChange({ full_text: event.target.value })}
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
            onChange={(event) => onFieldChange({ category_code: event.target.value })}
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
            onChange={(event) => onFieldChange({ priority_score: event.target.value })}
          />
        </div>

        {ORDER_FIELDS.map((field) => (
          <div key={field.id}>
            <label className={FIELD_LABEL} htmlFor={field.id}>
              {field.label}
            </label>
            <input
              id={field.id}
              type="number"
              step="any"
              className={FIELD_INPUT}
              value={fields[field.key]}
              readOnly={readOnly}
              onChange={(event) => updateOrder(field.key, event.target.value)}
            />
          </div>
        ))}

        <div className="md:col-span-2">
          <p className={FIELD_LABEL}>Modes</p>
          <div className="mt-1 flex flex-wrap gap-4">
            {MODES.map(([key, id, label]) => (
              <label
                key={id}
                className="flex min-h-[44px] items-center gap-2 text-control text-ink"
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={fields[key]}
                  disabled={readOnly}
                  onChange={(event) => updateMode(key, event.target.checked)}
                  className="h-4 w-4 accent-cerulean-900"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
