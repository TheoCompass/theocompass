"use client";

import { useId, useState } from "react";
import { Check, Copy, Mail, MessageSquare } from "lucide-react";
import { Button } from "../../_components/_Button";
import { Dialog } from "../../_components/_Dialog";

/**
 * A feedback note about one denomination record, or one answer inside it.
 *
 * The record is public and read-only, so the useful thing a reader can do is
 * say what is wrong or missing and point at the exact place. The dialog carries
 * that context into the email: denomination id, question id and text, the page
 * URL, and the field the reader selected. No account, no stored copy, no second
 * inbox; the same public contact address the footer already prints is the
 * destination.
 *
 * A mail client is not guaranteed, so the dialog also copies the composed text.
 * That is the fallback, not the primary path.
 */

const CONTACT_EMAIL = "theocompass.project@gmail.com";
const NOTE_MAX = 500;

export type FeedbackField = "record" | "answer" | "label" | "source" | "other";

const FIELD_OPTIONS: Array<{ value: FeedbackField; label: string }> = [
  { value: "record", label: "Record details" },
  { value: "answer", label: "An answer" },
  { value: "label", label: "Label or description" },
  { value: "source", label: "Source" },
  { value: "other", label: "Something else" },
];

const FIELD_LABELS: Record<FeedbackField, string> = {
  record: "record details",
  answer: "an answer",
  label: "a theological label or description",
  source: "a source",
  other: "something else",
};

function fieldLabel(field: FeedbackField): string {
  return FIELD_LABELS[field];
}

export function DenominationFeedback({
  denominationId,
  denominationName,
  questionId,
  questionText,
  initialField = "record",
  trigger = "link",
  label,
  className,
}: {
  denominationId: string;
  denominationName: string;
  /** The question this note is about, when it is about one answer. */
  questionId?: string;
  questionText?: string;
  initialField?: FeedbackField;
  /** A real button in the hero, or an inline text action beside an answer. */
  trigger?: "button" | "link";
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<FeedbackField>(initialField);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const noteId = useId();

  function openDialog() {
    setField(initialField);
    setNote("");
    setCopied(false);
    setCopyFailed(false);
    setOpen(true);
  }

  function composeText(): string {
    const page = typeof window === "undefined" ? "" : window.location.href;
    return [
      `Record: ${denominationName} (${denominationId})`,
      questionId
        ? `Question: ${questionId}${questionText ? ` — ${questionText}` : ""}`
        : null,
      `About: ${fieldLabel(field)}`,
      page ? `Page: ${page}` : null,
      "",
      note.trim(),
      "",
      "— Sent from the TheoCompass denomination page",
    ]
      .filter((line): line is string => line !== null)
      .join("\n");
  }

  function mailtoHref(): string {
    const subject = `Feedback on ${denominationName} (${denominationId})`;
    return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(composeText())}`;
  }

  function openEmail() {
    window.location.href = mailtoHref();
  }

  async function copyText() {
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(composeText());
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  const triggerLabel = label ?? "Feedback";

  return (
    <>
      {trigger === "button" ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={MessageSquare}
          onClick={openDialog}
          className={className}
        >
          {triggerLabel}
        </Button>
      ) : (
        <button
          type="button"
          onClick={openDialog}
          className={[
            "inline-flex min-h-6 items-center text-meta font-medium text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink",
            className ?? "",
          ].join(" ")}
        >
          {triggerLabel}
        </button>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        eyebrow="Feedback"
        title="Tell us what to fix"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={copied ? Check : Copy}
              onClick={copyText}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button type="button" size="sm" icon={Mail} onClick={openEmail}>
              Open email
            </Button>
          </>
        }
      >
        <p>
          This goes to the maintainer with the record and, when there is one, the
          answer already attached.
        </p>

        <div className="mt-3 space-y-2 rounded-card border border-rule bg-muted-soft p-3 text-control leading-snug text-ink-soft">
          <p>
            <span className="meta block">Record</span>
            {denominationName}{" "}
            <span className="text-ink-muted">({denominationId})</span>
          </p>
          {questionId && (
            <p className="border-t border-rule pt-2">
              <span className="meta block">Answer</span>
              {questionId}
              {questionText ? ` — ${questionText}` : ""}
            </p>
          )}
        </div>

        <div className="mt-4">
          <span className="meta block">What is this about?</span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FIELD_OPTIONS.map((option) => {
              const active = option.value === field;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setField(option.value);
                    setCopied(false);
                    setCopyFailed(false);
                  }}
                  className={[
                    "inline-flex min-h-8 items-center rounded-card border px-2.5 text-control transition-colors",
                    active
                      ? "border-cerulean-900 bg-cerulean-200 font-semibold text-ink"
                      : "border-rule-strong text-ink-soft hover:border-accent hover:text-ink",
                  ].join(" ")}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <label htmlFor={noteId} className="meta mt-4 block">
          What should change?{" "}
          <span className="normal-case tracking-normal">(optional)</span>
        </label>
        <textarea
          id={noteId}
          rows={3}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setCopied(false);
            setCopyFailed(false);
          }}
          placeholder={
            field === "source"
              ? "Where did you find this? A book, a page, or a link…"
              : "What should be different?"
          }
          className="field mt-2 w-full resize-none bg-paper-raised p-4 text-body text-ink placeholder:text-ink-muted"
        />
        <div className="mt-2 flex items-baseline justify-between gap-4 text-body text-ink-muted">
          <span>No account or email address is collected.</span>
          <span className="meta num shrink-0">
            {note.length}/{NOTE_MAX}
          </span>
        </div>

        <p className="mt-4 text-body leading-relaxed text-ink-muted" aria-live="polite">
          {copied
            ? "Copied. Paste it into an email if your mail app did not open."
            : copyFailed
              ? "Copy did not work in this browser. Use Open email instead."
              : "Open email launches your mail app with this text already written."}
        </p>
      </Dialog>
    </>
  );
}
