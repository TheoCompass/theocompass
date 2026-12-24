"use client";
import { useId, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { buttonClasses, IconButton } from "./_Button";
import { Heading } from "./_Heading";
import { useModalA11y } from "./_useModalA11y";
export { isAnyDialogOpen } from "./_useModalA11y";
export const DIALOG_BUTTON = {
  primary: buttonClasses({ variant: "primary" }),
  quiet: buttonClasses({ variant: "secondary" }),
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
  eyebrow: string;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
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
