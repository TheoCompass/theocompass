"use client";

import { useId, useState } from "react";
import { Check, Copy, Mail, MessageSquare } from "lucide-react";
import { Button } from "../../_components/_Button";
import { Dialog } from "../../_components/_Dialog";
import { SupportCallout } from "../../_components/_SupportCallout";

/**
 * A feedback note about one denomination record, or one answer inside it.
 *
 * The record is public and read-only, so the useful thing a reader can do is
 * say what is wrong or missing and point at the exact place. The dialog carries
 * that context into the email: denomination id, question id and text, the answer,
 * the page URL, and the feedback type the reader selected. No account, no stored
 * copy, no second inbox; the same public contact address the footer already
 * prints is the destination.
 *
 * A mail client is not guaranteed, so the dialog also copies the composed text.
 * That is the fallback, not the primary path.
 */

const CONTACT_EMAIL = "theocompass.project@gmail.com";
const NOTE_MAX = 500;

export type FeedbackType =
  | "record"
  | "description"
  | "inaccurate"
  | "missing"
  | "wording"
  | "source"
  | "other";

type FeedbackOption = { value: FeedbackType; label: string; hint: string };

const RECORD_OPTIONS: FeedbackOption[] = [
  {
    value: "record",
    label: "Record details",
    hint: "Name, dates, family, origin, or membership figures.",
  },
  {
    value: "description",
    label: "Overview",
    hint: "The introduction does not describe this tradition accurately.",
  },
  {
    value: "source",
    label: "Suggest a source",
    hint: "A citation for a claim in this record.",
  },
  {
    value: "other",
    label: "Something else",
    hint: "Anything the options above do not cover.",
  },
];

const ANSWER_OPTIONS: FeedbackOption[] = [
  {
    value: "inaccurate",
    label: "Wrong or misleading",
    hint: "This tradition does not hold this position, or the answer overstates it.",
  },
  {
    value: "missing",
    label: "Missing nuance",
    hint: "The answer is broadly right but needs an important qualification.",
  },
  {
    value: "wording",
    label: "Label or description",
    hint: "The label or its plain-language explanation is unclear or inaccurate.",
  },
  {
    value: "source",
    label: "Suggest a source",
    hint: "A citation that supports or corrects this answer.",
  },
  {
    value: "other",
    label: "Something else",
    hint: "Anything the options above do not cover.",
  },
];

function optionLabel(type: FeedbackType): string {
  const option =
    [...ANSWER_OPTIONS, ...RECORD_OPTIONS].find((candidate) => candidate.value === type);
  return option?.label ?? type;
}

export function DenominationFeedback({
  denominationId,
  denominationName,
  questionId,
  questionText,
  answerParts,
  initialField,
  trigger = "link",
  label,
  className,
}: {
  denominationId: string;
  denominationName: string;
  /** The question this note is about, when it is about one answer. */
  questionId?: string;
  questionText?: string;
  /** The selected answers to the question above, for precise context. */
  answerParts?: string[];
  initialField?: FeedbackType;
  /** A real button in the hero, or an inline text action beside an answer. */
  trigger?: "button" | "link";
  label?: string;
  className?: string;
}) {
  const defaultField: FeedbackType = initialField ?? (questionId ? "inaccurate" : "record");
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<FeedbackType>(defaultField);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [emailStarted, setEmailStarted] = useState(false);
  const noteId = useId();
  const options = questionId ? ANSWER_OPTIONS : RECORD_OPTIONS;
  const selectedOption = options.find((option) => option.value === field) ?? options[0]!;

  function openDialog() {
    setField(defaultField);
    setNote("");
    setCopied(false);
    setCopyFailed(false);
    setEmailStarted(false);
    setOpen(true);
  }

  function composeText(): string {
    const page = typeof window === "undefined" ? "" : window.location.href;
    return [
      `Record: ${denominationName} (${denominationId})`,
      questionId
        ? `Question: ${questionId}${questionText ? ` — ${questionText}` : ""}`
        : null,
      answerParts && answerParts.length > 0
        ? `Their answer: ${answerParts.join(" · ")}`
        : null,
      `Feedback type: ${optionLabel(field)}`,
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
    setEmailStarted(true);
    setCopied(false);
    setCopyFailed(false);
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
            "inline-flex min-h-[44px] items-center text-meta font-medium text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink",
            className ?? "",
          ].join(" ")}
        >
          {triggerLabel}
        </button>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        eyebrow={questionId ? "Feedback on this answer" : "General feedback"}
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
              <span className="meta block">Question</span>
              {questionId}
              {questionText ? ` — ${questionText}` : ""}
            </p>
          )}
          {questionId && answerParts && answerParts.length > 0 && (
            <p className="border-t border-rule pt-2">
              <span className="meta block">Their answer</span>
              {answerParts.map((part, index) => (
                <span key={`${index}-${part}`} className="block">
                  {part}
                </span>
              ))}
            </p>
          )}
        </div>

        <fieldset className="mt-4">
          <legend className="meta">What kind of feedback is this?</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {options.map((option) => {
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
                    "inline-flex min-h-[44px] items-center rounded-card border px-2.5 text-control transition-colors",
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
          <p className="mt-2 text-meta leading-relaxed text-ink-muted">
            {selectedOption.hint}
          </p>
        </fieldset>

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
              : field === "inaccurate"
                ? "What does this tradition actually believe or practise?"
                : field === "missing"
                  ? "Which important qualification is missing?"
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
        {(copied || emailStarted) && <SupportCallout compact className="mt-4" />}
      </Dialog>
    </>
  );
}
