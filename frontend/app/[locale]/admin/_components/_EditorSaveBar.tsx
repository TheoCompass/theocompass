"use client";

import { Button } from "../../_components/_Button";

/**
 * The one save control for a long moderator editor.
 *
 * It sticks below the moderator header (whose measured height is published as
 * `--mod-header-height` by `ModHeader`), so the operator can keep both the
 * unsaved state and the save action in view while working down a form several
 * screens tall. It sits at the top of the editor's form, so status and save
 * are on screen before the operator starts scrolling.
 */
export function EditorSaveBar({
  saving,
  dirty,
  disabled,
  label,
  onClick,
  testId,
}: {
  saving: boolean;
  dirty: boolean;
  disabled: boolean;
  label: string;
  onClick: () => void;
  testId: string;
}) {
  return (
    <div
      className="sticky z-30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-rule bg-paper/95 px-3 py-2 backdrop-blur-sm"
      style={{ top: "var(--mod-header-height, 6.5rem)" }}
    >
      <span aria-live="polite" className="text-meta text-ink-muted">
        {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
      </span>
      <Button
        type="button"
        size="sm"
        onClick={onClick}
        disabled={saving || disabled}
        data-testid={testId}
      >
        {label}
      </Button>
    </div>
  );
}
