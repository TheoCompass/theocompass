"use client";
import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { DIALOG_BUTTON, Dialog } from "../../_components/_Dialog";
export function FiltersHelpButton({ quickMode }: { quickMode: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[44px] items-center gap-1 px-2.5 py-1 text-control font-medium text-ink-muted transition-colors hover:bg-muted-soft hover:text-ink"
      >
        <CircleHelp aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
        What these mean
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        eyebrow="Filters"
        title="What these mean"
        footer={
          <button type="button" onClick={() => setOpen(false)} className={DIALOG_BUTTON.quiet}>
            Close
          </button>
        }
      >
        <dl className="space-y-4">
          <div>
            <dt className="font-semibold text-ink">Active only</dt>
            <dd className="mt-1">
              Hides the traditions that no longer exist, so the counts and the ranks follow what is
              practised today.
            </dd>
          </div>
          {/* "Rank by" only exists in the quick quiz, so the dialog never
              explains a control that is not on screen. */}
          {quickMode && (
            <div>
              <dt className="font-semibold text-ink">Families</dt>
              <dd className="mt-1">
                Ranks broad traditions instead of single denominations; a family scores the average
                of its members.
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-4 text-meta text-ink-muted">
          These change what is shown, not your scores.
        </p>
      </Dialog>
    </>
  );
}
