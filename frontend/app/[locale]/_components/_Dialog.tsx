"use client";

import { useId, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { buttonClasses, IconButton } from "./_Button";
import { Heading } from "./_Heading";
import { useModalA11y } from "./_useModalA11y";

export { isAnyDialogOpen } from "./_useModalA11y";

/**
 * The one modal.
 *
 * Three of these existed as three copies of `bg-black/50` + `rounded-lg
 * shadow-xl`, which is the shape a dialog takes when it has not been invited
 * into the design language. The app's grammar is: white plate, hairline rule,
 * 6px corner, a navy scrim under the one float shadow, and an eyebrow
 * in `.meta` above a serif title.
 *
 * Behaviour is here once so no caller can half-implement it: Escape closes, the
 * scrim closes, focus moves into the panel and returns to the trigger
 * afterwards, Tab stays inside, and `role="dialog"`/`aria-modal` give a screen
 * reader the boundary that `fixed inset-0` gives everyone else. Body scroll is
 * frozen while open, or a phone scrolls the page underneath and the dialog
 * looks stuck.
 */

/** Shared button vocabulary, so a "Restart" cannot be one red and one navy. */
export const DIALOG_BUTTON = {
  /** The one action a dialog exists for. */
  primary: buttonClasses({ variant: "primary" }),
  /** Cancel, Close, and anything reversible. */
  quiet: buttonClasses({ variant: "secondary" }),
  /** Destroys saved work. */
  danger: buttonClasses({ variant: "primary", tone: "danger" }),
} as const;

export function Dialog({
  open,
  onClose,
  eyebrow,
  title,
  children,
  footer,
  initialFocusRef,
}: {
  open: boolean;
  onClose: () => void;
  /** Two or three words in `.meta` caps, e.g. "Restart". */
  eyebrow: string;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Where focus lands on open. Defaults to the first focusable element. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("common");
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { trapTab } = useModalA11y({ open, onClose, panelRef, initialFocusRef });

  if (!open) return null;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 overflow-y-auto bg-ink/55 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="flex min-h-full items-center justify-center p-4"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onKeyDown={trapTab}
          className="card shadow-float animate-fade-in-up w-full max-w-sm outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-rule px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="meta">{eyebrow}</p>
              <Heading level={2} id={titleId} className="mt-2 text-ink">
                {title}
              </Heading>
            </div>
            <IconButton
              label={t("close")}
              icon={X}
              size="sm"
              onClick={onClose}
              className="-mr-2 -mt-2 shrink-0"
            />
          </div>

          <div className="px-4 py-4 text-body leading-relaxed text-ink-soft sm:px-6">
            {children}
          </div>

          {footer && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rule px-4 py-4 sm:px-6">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
