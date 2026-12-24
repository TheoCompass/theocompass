import { FilterBar, FilterInput, FilterSelect } from "../../_components/_TableFilters";
import type { ColumnKey } from "./question-list-model";
type SelectOption = { value: string; label: string };
const ANY: SelectOption = { value: "", label: "Any" };
const SELECT_OPTIONS: Record<"modes" | "options" | "scoring" | "validation", SelectOption[]> = {
  modes: [
    { value: "quick", label: "Quick" },
    { value: "standard", label: "Standard" },
    { value: "deep", label: "Deep" },
  ],
  options: [
    { value: "none", label: "None" },
    { value: "some", label: "1 or more" },
  ],
  scoring: [
    { value: "complete", label: "Complete" },
    { value: "incomplete", label: "Incomplete" },
    { value: "unscored", label: "Unscored" },
  ],
  validation: [
    { value: "errors", label: "Errors" },
    { value: "warnings", label: "Warnings" },
    { value: "clean", label: "Clean" },
  ],
};
type FilterField =
  | { kind: "input"; key: ColumnKey; label: string; placeholder?: string; inputMode?: "numeric" }
  | {
      kind: "select";
      key: ColumnKey;
      label: string;
      fromCategories?: boolean;
      options?: SelectOption[];
    };
const FIELDS: FilterField[] = [
  { kind: "input", key: "qid", label: "Id contains" },
  { kind: "select", key: "category", label: "Category", fromCategories: true },
  { kind: "input", key: "q", label: "Question contains" },
  { kind: "input", key: "priority", label: "Priority at least", placeholder: "Any", inputMode: "numeric" },
  { kind: "select", key: "modes", label: "Modes include", options: [ANY, ...SELECT_OPTIONS.modes] },
  { kind: "select", key: "options", label: "Options", options: [ANY, ...SELECT_OPTIONS.options] },
  { kind: "select", key: "scoring", label: "Scoring", options: [ANY, ...SELECT_OPTIONS.scoring] },
  { kind: "select", key: "validation", label: "Validation", options: [ANY, ...SELECT_OPTIONS.validation] },
];
export function QuestionFilters({
  filters,
  categories,
  onChange,
}: {
  filters: Record<ColumnKey, string>;
  categories: string[] | undefined;
  onChange: (key: ColumnKey, value: string) => void;
}) {
  return (
    <FilterBar>
      {FIELDS.map((field) => {
        if (field.kind === "input") {
          return (
            <FilterInput
              key={field.key}
              label={field.label}
              value={filters[field.key]}
              onChange={(value) => onChange(field.key, value)}
              placeholder={field.placeholder}
              inputMode={field.inputMode}
            />
          );
        }
        const options = field.fromCategories
          ? [ANY, ...(categories ?? []).map((category) => ({ value: category, label: category }))]
          : field.options ?? [];
        return (
          <FilterSelect
            key={field.key}
            label={field.label}
            value={filters[field.key]}
            onChange={(value) => onChange(field.key, value)}
            options={options}
          />
        );
      })}
    </FilterBar>
  );
}
