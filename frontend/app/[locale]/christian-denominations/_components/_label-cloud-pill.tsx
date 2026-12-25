import type { Label } from '../../../../lib/api-types';
import { CERTAINTY_TEXT, categoryTints } from '../../../../lib/palette';
import {
  QUIZ_CATEGORY_SHORT_LABELS,
  TIER_LABELS,
  TIER_DESCRIPTIONS,
} from '../_constants';
import { CertaintyMeter } from './_CertaintyMeter';
import { labelText } from './_label-cloud-helpers';
interface LabelPillProps {
  labelObj: Label;
  showTier: boolean;
  expandedLabel: string | null;
  hoveredLabel: string | null;
  onToggle: (labelText: string) => void;
  onHover: (labelText: string | null) => void;
}
export function LabelPill({
  labelObj,
  showTier,
  expandedLabel,
  hoveredLabel,
  onToggle,
  onHover,
}: LabelPillProps) {
  const actualLabelText = labelText(labelObj.label);
  const tolerance = Math.max(0, Math.min(4, labelObj.tolerance ?? 2));
  const certainty = Math.max(0, Math.min(3, labelObj.certainty ?? 0));
  const isExpandedLabel = expandedLabel === actualLabelText;
  const isHoveredLabel = hoveredLabel === actualLabelText;
  const isQuiet = Boolean(expandedLabel) && !isExpandedLabel;
  const certaintyWord = CERTAINTY_TEXT[certainty];
  const tierName = TIER_LABELS[tolerance];
  const categoryName =
    QUIZ_CATEGORY_SHORT_LABELS[labelObj.category] || labelObj.category || "General";
  const tints = categoryTints(labelObj.category);
  return (
    <div className={isExpandedLabel ? "w-full" : ""}>
      <button
        type="button"
        onClick={() => onToggle(actualLabelText)}
        onMouseEnter={() => onHover(actualLabelText)}
        onMouseLeave={() => onHover(null)}
        aria-expanded={isExpandedLabel}
        aria-label={`${actualLabelText}. ${[categoryName, certaintyWord, tierName]
          .filter(Boolean)
          .join(", ")}.`}
        className={`inline-flex min-h-[44px] max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-card border px-2.5 py-1 text-left text-control font-medium leading-tight text-ink transition-[background-color,border-color,opacity] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cerulean-600 md:min-h-0 ${
          isQuiet ? "opacity-70" : "opacity-100"
        }`}
        style={{
          borderColor: isExpandedLabel ? "var(--color-ink)" : tints.hue,
          backgroundColor: isHoveredLabel || isExpandedLabel ? tints.hoverWash : tints.wash,
        }}
      >
        <span className="min-w-0">{actualLabelText}</span>
        {showTier && (
          <span
            className={`shrink-0 rounded-card bg-muted-soft px-1.5 py-0.5 text-meta font-semibold leading-none ${
              isQuiet ? "text-ink" : "text-ink-soft"
            }`}
          >
            {tierName}
          </span>
        )}
        <CertaintyMeter value={certainty} className="ml-auto" />
      </button>

      {/* Full-row inspector: inherits the chip's topic hue. */}
      {isExpandedLabel && (
        <div
          className="mt-1.5 animate-fade-in overflow-hidden rounded-card border border-rule bg-paper-raised"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-rule px-3 py-2">
            <span className="flex items-center gap-1.5 text-meta font-semibold text-ink">
              <CertaintyMeter value={certainty} size="sm" />
              {certaintyWord}
            </span>
            <span className="flex items-center gap-1.5 text-meta text-ink-soft">
              <span className="num rounded-card bg-ink px-1 py-0.5 text-meta font-semibold leading-none text-paper">
                {tolerance + 1}/5
              </span>
              {tierName}
            </span>
            <span className="flex items-center gap-1.5 text-meta text-ink-muted">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: tints.hue }}
              />
              {categoryName}
            </span>
          </div>
          <div className="space-y-2 px-4 py-3">
            <p className="text-meta leading-snug text-ink-soft">
              {TIER_DESCRIPTIONS[tolerance]}
            </p>
            {labelObj.desc ? (
              <p className="text-body leading-relaxed text-ink-soft">{labelObj.desc}</p>
            ) : (
              <p className="text-body text-ink-muted">No additional context available.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
