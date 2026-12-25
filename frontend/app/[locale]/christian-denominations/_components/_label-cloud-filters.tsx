import type { Label } from '../../../../lib/api-types';
import { categoryTints } from '../../../../lib/palette';
import { QUIZ_CATEGORY_SHORT_LABELS } from '../_constants';
import { VIEW_MODES, type LabelCloudViewMode } from './_label-cloud-helpers';
interface LabelCloudFiltersProps {
  totalLabels: number;
  viewMode: LabelCloudViewMode;
  onSetViewMode: (mode: LabelCloudViewMode) => void;
  searchQuery: string;
  onSetSearchQuery: (query: string) => void;
  availableCategories: string[];
  activeCategories: Set<string>;
  onToggleCategory: (cat: string) => void;
  hasActiveFilters: boolean;
  onClearAllFilters: () => void;
  labelMap: Map<string, Label>;
}
export function LabelCloudFilters({
  totalLabels,
  viewMode,
  onSetViewMode,
  searchQuery,
  onSetSearchQuery,
  availableCategories,
  activeCategories,
  onToggleCategory,
  hasActiveFilters,
  onClearAllFilters,
  labelMap,
}: LabelCloudFiltersProps) {
  return (
    <div className="editorial-panel space-y-4 p-4 sm:p-6 md:p-8">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <p className="text-body text-ink-muted">
            {totalLabels} beliefs, ranked from core dogma to personal preference.
          </p>
        </div>

        <div
          role="group"
          aria-label="Group labels by"
          className="flex shrink-0 gap-1 rounded-card border border-rule bg-paper p-1"
        >
          {VIEW_MODES.map((mode) => {
            const isActive = mode.id === viewMode;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSetViewMode(mode.id)}
                className={`min-h-[44px] rounded-card px-3 py-1.5 text-control font-medium transition ${
                  isActive
                    ? "bg-ink text-paper"
                    : "text-ink-muted hover:bg-paper-raised/70 hover:text-ink"
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      {totalLabels > 12 && (
        <div className="space-y-2 md:space-y-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSetSearchQuery(e.target.value)}
              placeholder="Search labels…"
              className="field min-h-[44px] w-full bg-paper py-2 pl-9 pr-11 text-control text-ink placeholder:text-ink-muted"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear label search"
                onClick={() => onSetSearchQuery("")}
                className="absolute right-0 top-1/2 inline-flex h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-card text-ink-muted hover:text-ink-soft"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          {availableCategories.length > 1 && (
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="meta mr-1 shrink-0">Filter:</span>
              {availableCategories.map(cat => {
                const isActive = activeCategories.has(cat);
                const tints = categoryTints(cat);
                const count = Array.from(labelMap.values())
                  .filter(l => (l.category || "GEN") === cat).length;
                return (
                  <button
                    key={cat}
                    onClick={() => onToggleCategory(cat)}
                    aria-pressed={isActive}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-card border px-2.5 py-1 text-meta font-medium text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cerulean-600 md:min-h-0"
                    style={{
                      borderColor: tints.hue,
                      backgroundColor: isActive ? tints.hoverWash : tints.wash,
                    }}
                  >
                    {isActive && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 12 12"
                        className="h-2.5 w-2.5 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2 6.5 4.5 9 10 3" />
                      </svg>
                    )}
                    {QUIZ_CATEGORY_SHORT_LABELS[cat] || cat}
                    <span className="num opacity-60">{count}</span>
                  </button>
                );
              })}
              {hasActiveFilters && (
                <button
                  onClick={onClearAllFilters}
                  className="inline-flex min-h-[44px] items-center rounded-card border border-punch-300 px-2.5 py-1 text-control font-medium text-punch-ink transition-colors hover:bg-punch-soft"
                >
                  Clear all
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
