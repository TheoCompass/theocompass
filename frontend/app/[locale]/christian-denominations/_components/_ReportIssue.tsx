"use client";
import {
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Check, Flag } from "lucide-react";
import { IconButton } from "../../_components/_Button";
import { DIALOG_BUTTON, Dialog } from "../../_components/_Dialog";
import { SupportCallout } from "../../_components/_SupportCallout";
import { createClientId, reportQuestionIssue, type IssueType } from "../../../../lib/api";
import { trackEvent } from "../../../../lib/gtag";
import { APP_VERSION } from "../../../../lib/site";
import { modeLabel } from "../_helpers";
import type { Question } from "../_types";
import { nextRadioFromKey } from "./_radioKeys";
const REPORT_EMAIL = "theocompass.project@gmail.com";
const NOTE_MAX = 500;
const STORAGE_KEY = "theocompass.reportedQuestions";
let cachedRaw: string | null = null;
let cachedIds: string[] = [];
let cachePrimed = false;
const reportedListeners = new Set<() => void>();
const ISSUE_OPTIONS: Array<{ value: IssueType; label: string; hint: string }> = [
  { value: "typo", label: "Typo or wording", hint: "A misspelling, broken grammar, or a sentence that reads wrongly." },
  { value: "bad_options", label: "Wrong options", hint: "An answer is missing, duplicated, or says the wrong thing." },
  { value: "framing", label: "Loaded framing", hint: "The question assumes something unfair or hostile." },
  { value: "other", label: "Something else", hint: "Anything the three above do not cover." },
];
function readReported(): string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null; // private mode
  }
  if (cachePrimed && raw === cachedRaw) return cachedIds;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedIds = Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    cachedIds = [];
  }
  cachedRaw = raw;
  cachePrimed = true;
  return cachedIds;
}
function subscribeReported(onChange: () => void): () => void {
  reportedListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    reportedListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function rememberReported(questionId: string): void {
  try {
    const next = [questionId, ...readReported().filter((id) => id !== questionId)].slice(0, 100);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
  }
  for (const listener of reportedListeners) listener();
}
type Phase = "form" | "sending" | "sent" | "failed";
export function ReportIssueButton({
  question,
  selectedAnswerIds,
  mode,
  questionIndex,
}: {
  question: Question;
  selectedAnswerIds: string[];
  mode: "quick" | "standard" | "deep";
  questionIndex: number;
}) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [issueType, setIssueType] = useState<IssueType>("typo");
  const [note, setNote] = useState("");
  const [flagId, setFlagId] = useState(() => createClientId());
  const noteId = useId();
  const firstOptionRef = useRef<HTMLButtonElement>(null);
  const reported = useSyncExternalStore(
    subscribeReported,
    () => readReported().includes(question.id),
    () => false
  );
  const startReport = () => {
    if (phase === "sent") {
      setFlagId(createClientId());
      setIssueType("typo");
      setNote("");
      setPhase("form");
    }
    setOpen(true);
  };
  const close = () => setOpen(false);
  const submit = async () => {
    setPhase("sending");
    const outcome = await reportQuestionIssue({
      flagId,
      questionId: question.id,
      issueType,
      answerId: selectedAnswerIds[0] ?? null,
      note: note.trim() ? note.trim() : null,
      mode,
      questionIndex,
      appVersion: APP_VERSION,
    });
    if (outcome === "failed") {
      setPhase("failed");
      return;
    }
    rememberReported(question.id);
    setPhase("sent");
    trackEvent("question_issue_reported", { question_id: question.id, issue_type: issueType });
  };
  const mailtoHref = `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(
    `Question ${question.id}`
  )}&body=${encodeURIComponent(
    `${question.question}\n\nProblem: ${issueType}\n${
      note.trim() ? `\n${note.trim()}\n` : ""
    }\n(Q${questionIndex + 1}, ${mode} mode)`
  )}`;
  return (
    <>
      <IconButton
        label={
          reported
            ? "Question already reported"
            : `Report a problem with question ${questionIndex + 1}`
        }
        icon={reported ? Check : Flag}
        size="sm"
        aria-haspopup="dialog"
        onClick={startReport}
        className={reported ? "text-tier-1" : undefined}
      />

      <Dialog
        open={open}
        onClose={close}
        eyebrow="Report"
        title={phase === "sent" ? "Thank you" : "Something wrong here?"}
        initialFocusRef={firstOptionRef}
        footer={
          phase === "sent" ? (
            <button type="button" onClick={close} className={DIALOG_BUTTON.primary}>
              Close
            </button>
          ) : (
            <>
              <button type="button" onClick={close} className={DIALOG_BUTTON.quiet}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void submit()}
                disabled={phase === "sending"}
                className={`${DIALOG_BUTTON.primary} ${
                  phase === "sending" ? "cursor-wait opacity-70" : ""
                }`}
              >
                {phase === "sending" ? "Sending…" : phase === "failed" ? "Try again" : "Send report"}
              </button>
            </>
          )
        }
      >
        <ReportContext question={question} mode={mode} questionIndex={questionIndex} />

        {phase === "sent" ? (
          <>
            <p className="mt-4">
              Your report is filed. It lands in the same queue as the roadmap tasks and is
              read before the next data update. Nothing about you is stored with it — no
              email address, no account, no location.
            </p>
            <SupportCallout compact className="mt-4" />
          </>
        ) : (
          <ReportForm
            issueType={issueType}
            onSelectType={setIssueType}
            note={note}
            onChangeNote={setNote}
            noteId={noteId}
            firstOptionRef={firstOptionRef}
            failed={phase === "failed"}
            mailtoHref={mailtoHref}
          />
        )}
      </Dialog>
    </>
  );
}
function ReportContext({
  question,
  mode,
  questionIndex,
}: {
  question: Question;
  mode: "quick" | "standard" | "deep";
  questionIndex: number;
}) {
  return (
    <>
      <p className="meta num">
        Q{questionIndex + 1} · {modeLabel(mode)} · {question.id}
      </p>
      <p className="mt-2 border-l-2 border-accent pl-4 text-body leading-snug text-ink-soft">
        {question.question}
      </p>
    </>
  );
}
function ReportForm({
  issueType,
  onSelectType,
  note,
  onChangeNote,
  noteId,
  firstOptionRef,
  failed,
  mailtoHref,
}: {
  issueType: IssueType;
  onSelectType: (type: IssueType) => void;
  note: string;
  onChangeNote: (note: string) => void;
  noteId: string;
  firstOptionRef: React.RefObject<HTMLButtonElement | null>;
  failed: boolean;
  mailtoHref: string;
}) {
  const selectedIndex = ISSUE_OPTIONS.findIndex((option) => option.value === issueType);
  const tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const moveIssueType = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = nextRadioFromKey(event);
    if (!target) return;
    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    );
    const option = ISSUE_OPTIONS[radios.indexOf(target)];
    if (!option) return;
    onSelectType(option.value);
    target.focus();
  };
  return (
    <>
      <div
        role="radiogroup"
        aria-label="What is wrong?"
        className="mt-4 space-y-2"
        onKeyDown={moveIssueType}
      >
        {ISSUE_OPTIONS.map((option, index) => {
          const selected = issueType === option.value;
          return (
            <button
              key={option.value}
              ref={index === 0 ? firstOptionRef : undefined}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={index === tabStopIndex ? 0 : -1}
              onClick={() => onSelectType(option.value)}
              className={`flex w-full items-start gap-4 rounded-card border p-4 text-left transition-colors ${
                selected
                  ? "border-accent bg-accent-soft"
                  : "border-rule hover:bg-muted-soft"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full border transition-colors ${
                  selected ? "border-accent bg-accent" : "border-rule-strong"
                }`}
              />
              <span className="min-w-0">
                <span className="block text-body font-medium text-ink">{option.label}</span>
                <span className="mt-2 block text-body leading-snug text-ink-muted">
                  {option.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <label htmlFor={noteId} className="meta mt-4 block">
        Anything else?{" "}
        <span className="normal-case tracking-normal">(optional)</span>
      </label>
      <textarea
        id={noteId}
        rows={3}
        maxLength={NOTE_MAX}
        value={note}
        onChange={(event) => onChangeNote(event.target.value)}
        placeholder="What were you expecting instead?"
        className="field mt-2 w-full resize-none bg-paper-raised p-4 text-body text-ink placeholder:text-ink-muted"
      />
      <div className="mt-2 flex items-baseline justify-between gap-4 text-body text-ink-muted">
        <span>No email address, no account — this note is all we get.</span>
        <span className="meta num shrink-0">
          {note.length}/{NOTE_MAX}
        </span>
      </div>

      {failed && (
        <p
          role="alert"
          className="mt-4 rounded-card border border-rule-strong bg-muted-soft p-4 text-body leading-snug text-ink-soft"
        >
          That did not reach the server.{" "}
          <a href={mailtoHref} className="font-medium text-punch-ink underline">
            Email it instead
          </a>{" "}
          — it opens your mail app with this question already written out.
        </p>
      )}
    </>
  );
}
