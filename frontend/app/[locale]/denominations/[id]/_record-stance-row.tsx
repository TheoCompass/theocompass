import {
  QUIZ_CATEGORY_COLORS, QUIZ_CATEGORY_COLORS_DEFAULT, QUIZ_CATEGORY_SHORT_LABELS,
  TIER_DESCRIPTIONS, TIER_LABELS, tierPlate,
} from "../../christian-denominations/_constants";
import type { PublicStance } from "../_api";
import { Citation } from "./_Citation";
import { DenominationFeedback } from "./_DenominationFeedback";
import { SILENCE_STANCE_COPY, silenceToneOf } from "./_silence";
import { StanceLabel } from "./_StanceLabel";
function Badge({ children }: { children: string }) {
  return <span className="meta rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft">{children}</span>;
}
export function StanceRow({ stance, showCategory, denominationId, denominationName }: {
  stance: PublicStance;
  showCategory: boolean;
  denominationId: string;
  denominationName: string;
}) {
  const sources = stance.sources ?? { answer: [] };
  const importance = typeof stance.importance === "number" ? stance.importance : null;
  const importanceLabel = importance === null ? null : TIER_LABELS[importance];
  const tone = QUIZ_CATEGORY_COLORS[stance.category_code] ?? QUIZ_CATEGORY_COLORS_DEFAULT;
  const category = QUIZ_CATEGORY_SHORT_LABELS[stance.category_code] ?? (stance.category_code === "" ? "General" : stance.category_code);
  const blank = stance.answer_text.trim() === "";
  const silenceTone = blank ? silenceToneOf(stance) : null;
  const silenceCopy = silenceTone === null ? null : SILENCE_STANCE_COPY[silenceTone];
  const answerParts = (stance.answer_parts ?? []).map((part) => part.trim()).filter((part) => part !== "");
  const shownAnswerParts = answerParts.length > 0 ? answerParts : blank ? [] : [stance.answer_text];
  const labels = stance.answer_labels ?? [];
  const descriptions = stance.answer_descriptions ?? [];
  const optionIds = stance.answer_option_ids ?? [];
  const optionSources = stance.option_sources ?? {};
  const labelled = labels
    .map((label, index) => ({
      label: label.trim(),
      description: (descriptions[index] ?? "").trim(),
      sources: optionIds[index] ? optionSources[optionIds[index]] ?? [] : [],
    }))
    .filter((entry) => entry.label !== "");
  const feedbackBase = {
    denominationId, denominationName, questionId: stance.question_id, questionText: stance.question_text,
    answerParts: shownAnswerParts, trigger: "link" as const,
  };
  return (
    <li className="rounded-card border border-rule bg-paper-raised p-4 shadow-plate sm:p-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-10">
        <div className="min-w-0">
          {showCategory && (
            <p className="meta flex items-center gap-1.5">
              <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
              {category}
            </p>
          )}
          <p role="heading" aria-level={3} className={["text-control font-medium leading-relaxed text-ink-soft", showCategory ? "mt-2" : ""].join(" ")}>
            {stance.question_text}
          </p>
          <div className="mt-1.5">
            <Citation sources={stance.question_sources} label="Citation for question" />
          </div>
        </div>
        <div className={`min-w-0 border-l-2 ${tone.border} pl-4 sm:pl-5`}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="meta">Their answer</p>
            {!blank && <DenominationFeedback {...feedbackBase} initialField="inaccurate" label="Feedback on this answer" />}
          </div>
          {silenceTone !== null && silenceCopy !== null ? (
            <>
              <p className={`mt-1 text-body font-semibold leading-relaxed ${silenceTone === "hostile" ? "text-punch-ink" : "text-ink"}`}>{silenceCopy.headline}</p>
              <p className="mt-1 max-w-[62ch] text-control leading-relaxed text-ink-muted">{silenceCopy.detail}</p>
            </>
          ) : blank ? (
            <>
              <p className="mt-1 text-body font-semibold leading-relaxed text-ink-muted">No answer recorded</p>
              <p className="mt-1 max-w-[62ch] text-control leading-relaxed text-ink-muted">Treated as neutral in the match: midpoint 50 on every axis, certainty 0, importance 2.</p>
            </>
          ) : shownAnswerParts.length > 1 ? (
            <ul className="mt-1 max-w-[62ch] list-disc space-y-1.5 pl-5 text-body font-semibold leading-relaxed text-ink marker:text-ink-muted">
              {shownAnswerParts.map((part, index) => <li key={`${index}-${part}`}>{part}</li>)}
            </ul>
          ) : (
            <p className="mt-1 max-w-[62ch] text-body font-semibold leading-relaxed text-ink">{shownAnswerParts[0] ?? stance.answer_text}</p>
          )}
          {!blank && labelled.length > 0 && <StanceLabel entries={labelled} />}
          {(!blank || silenceTone !== null) && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-2.5">
              {stance.certainty !== "" && (
                <span className="flex items-center gap-1.5">
                  <span className="meta">Certainty</span>
                  <Badge>{stance.certainty}</Badge>
                </span>
              )}
              {importance !== null && importanceLabel !== null && (
                <span className="flex items-center gap-1.5">
                  <span className="meta">Importance</span>
                  <span title={TIER_DESCRIPTIONS[importance]} className={`meta rounded-card border border-rule px-1.5 py-[0.05rem] text-ink ${tierPlate(importance)}`}>
                    {importanceLabel}
                  </span>
                </span>
              )}
              <span className="flex items-center gap-1.5">
                {sources.answer.length > 0 && <span className="meta">Sources</span>}
                {sources.answer.length > 0 ? (
                  <Citation sources={sources.answer} label="Citation for answer" />
                ) : (
                  <DenominationFeedback {...feedbackBase} initialField="source" label="Suggest a source" />
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
