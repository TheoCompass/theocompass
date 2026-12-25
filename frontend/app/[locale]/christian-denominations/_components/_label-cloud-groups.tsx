import { categoryTints } from '../../../../lib/palette';
import { tierPlate, tierWeight } from '../_constants';
import { LabelPill } from './_label-cloud-pill';
import {
  labelText,
  toleranceDescription,
  type CategoryGroup,
  type ImportanceGroup,
  type LabelCloudViewMode,
} from './_label-cloud-helpers';
import { TierNumeral } from './_TierNumeral';
interface LabelCloudGroupsProps {
  viewMode: LabelCloudViewMode;
  importanceGroups: ImportanceGroup[];
  categoryGroups: CategoryGroup[];
  collapsedGroups: Set<string>;
  onToggleGroup: (title: string) => void;
  hasActiveFilters: boolean;
  onClearAllFilters: () => void;
  expandedLabel: string | null;
  hoveredLabel: string | null;
  onToggleExpanded: (labelKey: string) => void;
  onHover: (labelText: string | null) => void;
  filteredCount: number;
  totalLabels: number;
}
function EmptyLabels({
  hasActiveFilters,
  onClearAllFilters,
}: {
  hasActiveFilters: boolean;
  onClearAllFilters: () => void;
}) {
  return (
    <div className="rounded-card border border-dashed border-rule-strong bg-paper-raised px-6 py-12 text-center sm:py-16">
      <p className="text-body font-medium text-ink-soft">No labels match your current filters.</p>
      {hasActiveFilters && (
        <button onClick={onClearAllFilters} className="mt-2 inline-flex min-h-[44px] items-center text-control text-accent hover:text-accent font-medium">
          Clear all filters
        </button>
      )}
    </div>
  );
}
function ImportanceGroups({
  groups,
  expandedLabel,
  hoveredLabel,
  onToggleExpanded,
  onHover,
}: {
  groups: ImportanceGroup[];
  expandedLabel: string | null;
  hoveredLabel: string | null;
  onToggleExpanded: (labelKey: string) => void;
  onHover: (labelText: string | null) => void;
}) {
  return (
    <div className="space-y-2 md:space-y-3">
      {groups.filter((group) => group.labels.length > 0).map((group) => (
        <div
          key={group.tolerance}
          className={`overflow-hidden rounded-card border border-rule ${tierPlate(group.tolerance)} ${tierWeight(group.tolerance).rail}`}
        >
          <div className="border-b border-rule bg-paper-raised/75 px-3 py-2.5 sm:px-5 sm:py-3">
            <div className="flex items-center gap-2">
              <TierNumeral tolerance={group.tolerance} />
              <span className="text-control font-semibold text-ink">{group.title}</span>
              <span className="num ml-auto text-meta text-ink-muted">
                {group.labels.length} {group.labels.length === 1 ? "label" : "labels"}
              </span>
            </div>
            <p className="mt-0.5 text-meta leading-snug text-ink-muted">
              {toleranceDescription(group.tolerance)}
            </p>
          </div>

          <div className="px-3 py-3 sm:px-5 sm:py-4">
            <div className="flex flex-wrap gap-2">
              {group.labels.map((labelObj, idx) => (
                <LabelPill
                  key={`imp-${group.tolerance}-${idx}-${labelText(labelObj.label)}`}
                  labelObj={labelObj}
                  showTier={false}
                  expandedLabel={expandedLabel}
                  hoveredLabel={hoveredLabel}
                  onToggle={onToggleExpanded}
                  onHover={onHover}
                />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
function TopicGroups({
  groups,
  collapsedGroups,
  onToggleGroup,
  expandedLabel,
  hoveredLabel,
  onToggleExpanded,
  onHover,
}: {
  groups: CategoryGroup[];
  collapsedGroups: Set<string>;
  onToggleGroup: (title: string) => void;
  expandedLabel: string | null;
  hoveredLabel: string | null;
  onToggleExpanded: (labelKey: string) => void;
  onHover: (labelText: string | null) => void;
}) {
  return (
    <div className="space-y-2">
      {groups.map((group) => {
        const isExpanded = !collapsedGroups.has(group.title);
        return (
          <div key={group.id} className="overflow-hidden rounded-card border border-rule bg-paper-raised">
            <button
              onClick={() => onToggleGroup(group.title)}
              aria-expanded={isExpanded}
              className="flex min-h-[44px] w-full items-center justify-between px-3 py-2.5 text-left transition-colors hover:bg-cerulean-50 sm:px-5 sm:py-3.5"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: categoryTints(group.id).hue }}
                />
                <span className="font-semibold text-ink">{group.shortTitle}</span>
                <span className="rounded-card bg-muted-soft px-2 py-0.5 text-meta font-medium text-ink-muted">
                  {group.labels.length}
                </span>
              </div>
              <svg
                className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <div className={`transition-all duration-300 ease-in-out overflow-hidden ${
              isExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
            }`}>
              <div className="px-3 pb-3 pt-1 sm:px-5 sm:pb-4">
                <div className="flex flex-wrap gap-2">
                  {group.labels.map((labelObj, idx) => (
                    <LabelPill
                      key={`cat-${group.id}-${idx}-${labelText(labelObj.label)}`}
                      labelObj={labelObj}
                      showTier
                      expandedLabel={expandedLabel}
                      hoveredLabel={hoveredLabel}
                      onToggle={onToggleExpanded}
                      onHover={onHover}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function LabelCloudGroups({
  viewMode,
  importanceGroups,
  categoryGroups,
  collapsedGroups,
  onToggleGroup,
  hasActiveFilters,
  onClearAllFilters,
  expandedLabel,
  hoveredLabel,
  onToggleExpanded,
  onHover,
  filteredCount,
  totalLabels,
}: LabelCloudGroupsProps) {
  const isImportanceEmpty = viewMode === "importance" &&
    importanceGroups.every((group) => group.labels.length === 0);
  return (
    <div key={viewMode} className="animate-fade-in space-y-2 md:space-y-3">
      {viewMode === "importance" ? (
        isImportanceEmpty ? (
          <EmptyLabels hasActiveFilters={hasActiveFilters} onClearAllFilters={onClearAllFilters} />
        ) : (
          <ImportanceGroups
            groups={importanceGroups}
            expandedLabel={expandedLabel}
            hoveredLabel={hoveredLabel}
            onToggleExpanded={onToggleExpanded}
            onHover={onHover}
          />
        )
      ) : categoryGroups.length === 0 ? (
        <EmptyLabels hasActiveFilters={hasActiveFilters} onClearAllFilters={onClearAllFilters} />
      ) : (
        <TopicGroups
          groups={categoryGroups}
          collapsedGroups={collapsedGroups}
          onToggleGroup={onToggleGroup}
          expandedLabel={expandedLabel}
          hoveredLabel={hoveredLabel}
          onToggleExpanded={onToggleExpanded}
          onHover={onHover}
        />
      )}

      <div className="text-center text-meta text-ink-muted pt-1">
        Showing {filteredCount} of {totalLabels} labels
        {hasActiveFilters && ` (filtered)`}
      </div>
    </div>
  );
}
