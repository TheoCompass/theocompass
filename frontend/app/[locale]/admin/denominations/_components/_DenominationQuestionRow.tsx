"use client";
import { BookOpen } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { CERTAINTY_LABELS, TOLERANCE_LABELS } from "../../../../../../shared/rules/labels.js";
import type { AnswerView, DenominationError, QuestionView } from "../_api";
import {
  FIELD_INPUT,
  FIELD_LABEL,
  SILENCE_APATHETIC,
  SILENCE_HOSTILE,
  primaryOption,
  silenceKindOf,
  stanceValueOf,
} from "./_denominationEditorModel";
export function DenominationQuestionRow({
  question,
  answer,
  errors,
  axisKeys,
  scoring,
  onAnswer,
  onOpenSources,
}: {
  question: QuestionView;
  answer: AnswerView | undefined;
  errors: DenominationError[];
  axisKeys: string[];
  scoring: Record<string, Record<string, number | null>>;
  onAnswer: (questionId: string, patch: Partial<AnswerView>) => void;
  onOpenSources: (questionId: string) => void;
}) {
  const cell = answer?.answer_text ?? "";
  const silenceKind = silenceKindOf(answer);
  const stanceValue = stanceValueOf(answer);
  const option = cell === "" ? undefined : primaryOption(question, cell);
  const scores = option === undefined ? undefined : scoring[option.id];
  const rowFailed = errors.some((finding) => finding.column.startsWith(`${question.id}_`));
  function chooseStance(value: string) {
    if (value === "") {
      onAnswer(question.id, { answer_text: "", certainty: "", tolerance: "" });
    } else if (value === SILENCE_APATHETIC) {
      onAnswer(question.id, {
        answer_text: "",
        certainty: "Not Sure",
        tolerance: "Discerning",
      });
    } else if (value === SILENCE_HOSTILE) {
      onAnswer(question.id, {
        answer_text: "",
        certainty: "Certain",
        tolerance: "Opposed",
      });
    } else {
      onAnswer(question.id, { answer_text: value });
    }
  }
  return (
    <li
      className={`border-t border-rule pt-4 first:border-t-0 first:pt-0 ${
        rowFailed ? "border-l-2 border-punch-ink pl-3" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="num text-meta text-ink-muted">{question.id}</span>
        <span className="flex items-center gap-1.5">
          <span className="text-micro text-ink-muted">{question.category_code ?? ""}</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-w-[44px]"
            aria-label={`Sources for ${question.id}`}
            onClick={() => onOpenSources(question.id)}
          >
            <BookOpen aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">Sources</span>
          </Button>
        </span>
      </div>
      <p className="mt-1 text-control leading-snug font-semibold text-ink">
        {question.full_text}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={FIELD_LABEL} htmlFor={`answer-${question.id}`}>
            Answer or silence
          </label>
          <select
            id={`answer-${question.id}`}
            className={FIELD_INPUT}
            value={stanceValue}
            onChange={(event) => chooseStance(event.target.value)}
          >
            <option value="">&mdash; unanswered &mdash;</option>
            <option value={SILENCE_APATHETIC}>
              Silent &mdash; not addressed (Not Sure &middot; Discerning)
            </option>
            <option value={SILENCE_HOSTILE}>
              Silent &mdash; opposed to the question (Certain &middot; Opposed)
            </option>
            {question.options.map((candidate) => (
              <option key={candidate.id} value={candidate.answer_text}>
                {candidate.answer_text}
              </option>
            ))}
          </select>
          {silenceKind !== null && (
            <p className="mt-1.5 text-meta leading-snug text-ink-muted">
              Recorded as a{" "}
              {silenceKind === "hostile" ? "hostile" : "not-addressed"} silence: no accepted
              answer, with the labels fixed to this pair. Add a source under Sources to
              explain why the tradition is silent.
            </p>
          )}
        </div>

        <div>
          <label className={FIELD_LABEL} htmlFor={`certainty-${question.id}`}>
            Certainty
          </label>
          <select
            id={`certainty-${question.id}`}
            className={FIELD_INPUT}
            value={answer?.certainty ?? ""}
            onChange={(event) => onAnswer(question.id, { certainty: event.target.value })}
          >
            <option value="">&mdash;</option>
            {CERTAINTY_LABELS.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={FIELD_LABEL} htmlFor={`tolerance-${question.id}`}>
            Importance
          </label>
          <select
            id={`tolerance-${question.id}`}
            className={FIELD_INPUT}
            value={answer?.tolerance ?? ""}
            onChange={(event) => onAnswer(question.id, { tolerance: event.target.value })}
          >
            <option value="">&mdash;</option>
            {TOLERANCE_LABELS.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {option !== undefined && (
        <details className="mt-3 border-t border-rule pt-2">
          <summary className="meta inline-flex min-h-[44px] cursor-pointer items-center text-ink-muted">
            Axis scores for this option
          </summary>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-3">
            {axisKeys.map((key) => (
              <div key={key} className="flex items-baseline justify-between gap-2">
                <dt className="text-micro text-ink-muted">{key.replaceAll("_", " ")}</dt>
                <dd className="num text-meta text-ink">{scores?.[key] ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </li>
  );
}
