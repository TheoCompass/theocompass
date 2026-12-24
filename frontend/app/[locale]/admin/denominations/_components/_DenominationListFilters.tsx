"use client";
import { ChevronDown, RotateCcw } from "lucide-react";
import { Button } from "../../../_components/_Button";
import type { DenominationFilter } from "../_api";
import { FILTERS, type ColumnKey } from "./_denominationListModel";
import { FilterBar, FilterInput, FilterSelect } from "../../_components/_TableFilters";
export function DenominationPresetBar({
  filter,
  filtersOpen,
  hasColumnFilters,
  filterCount,
  loading,
  onFilterChange,
  onRefresh,
  onToggleFilters,
}: {
  filter: DenominationFilter;
  filtersOpen: boolean;
  hasColumnFilters: boolean;
  filterCount: number;
  loading: boolean;
  onFilterChange: (filter: DenominationFilter) => void;
  onRefresh: () => void;
  onToggleFilters: () => void;
}) {
  return (
    <>
      <div role="group" aria-label="Filter denominations" className="mt-5 flex flex-wrap gap-1.5">
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(option.value)}
              className={`meta inline-flex min-h-[44px] items-center rounded-card border px-2.5 py-1 transition-colors ${
                active
                  ? "border-cerulean-900 bg-cerulean-900 text-paper"
                  : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink"
              }`}
            >
              {option.label}
            </button>
          );
        })}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onRefresh} disabled={loading}>
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          {loading ? "Refreshing" : "Refresh"}
        </Button>
      </div>

      <button
        type="button"
        aria-expanded={filtersOpen}
        onClick={onToggleFilters}
        className="mt-4 flex min-h-[44px] w-full items-center justify-between rounded-card border border-rule bg-paper-raised px-3 text-control font-medium text-ink md:hidden"
      >
        <span>Filters{hasColumnFilters ? ` (${filterCount})` : ""}</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
    </>
  );
}
export function DenominationColumnFilters({
  filtersOpen,
  columnFilters,
  families,
  onChange,
}: {
  filtersOpen: boolean;
  columnFilters: Record<ColumnKey, string>;
  families: string[];
  onChange: (key: ColumnKey, value: string) => void;
}) {
  return (
    <div className={filtersOpen ? "" : "hidden md:block"}>
      <FilterBar>
        <FilterInput
          label="Id contains"
          value={columnFilters.did}
          onChange={(value) => onChange("did", value)}
        />
        <FilterInput
          label="Name contains"
          value={columnFilters.name}
          onChange={(value) => onChange("name", value)}
        />
        <FilterSelect
          label="Family"
          value={columnFilters.family}
          onChange={(value) => onChange("family", value)}
          options={[
            { value: "", label: "Any" },
            ...families.map((family) => ({ value: family, label: family })),
          ]}
        />
        <FilterSelect
          label="Active"
          value={columnFilters.active}
          onChange={(value) => onChange("active", value)}
          options={[
            { value: "", label: "Any" },
            { value: "active", label: "Active" },
            { value: "historic", label: "Historic" },
          ]}
        />
        <FilterSelect
          label="Answers"
          value={columnFilters.answers}
          onChange={(value) => onChange("answers", value)}
          options={[
            { value: "", label: "Any" },
            { value: "none", label: "None" },
            { value: "some", label: "1 or more" },
          ]}
        />
        <FilterSelect
          label="Quick coverage"
          value={columnFilters.quick}
          onChange={(value) => onChange("quick", value)}
          options={[
            { value: "", label: "Any" },
            { value: "complete", label: "Complete" },
            { value: "incomplete", label: "Incomplete" },
            { value: "none", label: "None answered" },
          ]}
        />
        <FilterSelect
          label="Validation"
          value={columnFilters.validation}
          onChange={(value) => onChange("validation", value)}
          options={[
            { value: "", label: "Any" },
            { value: "errors", label: "Errors" },
            { value: "clean", label: "Clean" },
          ]}
        />
      </FilterBar>
    </div>
  );
}
