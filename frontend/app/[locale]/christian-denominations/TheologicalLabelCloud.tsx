"use client";
import { useState, useMemo } from "react";
import type { Label } from "../../../lib/api-types";
import { CertaintyMeter } from "./_components/_CertaintyMeter";
import {
  availableCategories,
  buildCategoryGroups,
  buildImportanceGroups,
  filterLabels,
  labelText,
  uniqueLabels,
  type LabelCloudViewMode,
} from "./_components/_label-cloud-helpers";
import { LabelCloudFilters } from "./_components/_label-cloud-filters";
import { LabelCloudGroups } from "./_components/_label-cloud-groups";
export type { Label } from "../../../lib/api-types";
export { labelText, uniqueLabels } from "./_components/_label-cloud-helpers";
interface TheologicalLabelCloudProps {
  userLabels: Label[];
  className?: string;
}
export default function TheologicalLabelCloud({ userLabels, className = "" }: TheologicalLabelCloudProps) {
  const [viewMode, setViewMode] = useState<LabelCloudViewMode>("importance");
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [expandedLabel, setExpandedLabel] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategories, setActiveCategories] = useState<Set<string>>(new Set());
  const labelMap = useMemo(() => {
    const map = new Map<string, Label>();
    for (const labelObj of uniqueLabels(userLabels)) {
      map.set(labelText(labelObj.label), labelObj);
    }
    return map;
  }, [userLabels]);
  const filteredLabels = useMemo(() => {
    return filterLabels(Array.from(labelMap.values()), searchQuery, activeCategories);
  }, [labelMap, searchQuery, activeCategories]);
  const allImportanceGroups = useMemo(() => buildImportanceGroups(filteredLabels), [filteredLabels]);
  const categoryGroups = useMemo(() => buildCategoryGroups(filteredLabels), [filteredLabels]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const toggleGroup = (title: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };
  const categoryChips = useMemo(() => availableCategories(labelMap), [labelMap]);
  const toggleCategoryFilter = (cat: string) => {
    setActiveCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };
  const clearAllFilters = () => {
    setSearchQuery("");
    setActiveCategories(new Set());
  };
  const hasActiveFilters = searchQuery.length > 0 || activeCategories.size > 0;
  const toggleExpandedLabel = (labelKey: string) => {
    setExpandedLabel(prev => prev === labelKey ? null : labelKey);
  };
  const totalLabels = labelMap.size;
  if (!userLabels || userLabels.length === 0) return null;
  return (
    <div className={`space-y-4 ${className}`}>
      <LabelCloudFilters
        totalLabels={totalLabels}
        viewMode={viewMode}
        onSetViewMode={setViewMode}
        searchQuery={searchQuery}
        onSetSearchQuery={setSearchQuery}
        availableCategories={categoryChips}
        activeCategories={activeCategories}
        onToggleCategory={toggleCategoryFilter}
        hasActiveFilters={hasActiveFilters}
        onClearAllFilters={clearAllFilters}
        labelMap={labelMap}
      />

      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <CertaintyMeter value={3} />
          Bars show how sure the answer was: no bars = Not sure, 1 = Leaning, 2 = Pretty sure, 3 = Certain.
        </span>
      </p>

      <LabelCloudGroups
        viewMode={viewMode}
        importanceGroups={allImportanceGroups}
        categoryGroups={categoryGroups}
        collapsedGroups={collapsedGroups}
        onToggleGroup={toggleGroup}
        hasActiveFilters={hasActiveFilters}
        onClearAllFilters={clearAllFilters}
        expandedLabel={expandedLabel}
        hoveredLabel={hoveredLabel}
        onToggleExpanded={toggleExpandedLabel}
        onHover={setHoveredLabel}
        filteredCount={filteredLabels.length}
        totalLabels={totalLabels}
      />
    </div>
  );
}
