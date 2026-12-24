import { FiltersHelpButton } from "./_FiltersHelp";
import type { ResultsTabId } from "./_sections/_panelTypes";
export function DashboardToggle<T extends string | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="meta hidden sm:inline">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex overflow-hidden rounded-card border border-rule-strong"
      >
        {options.map((option) => {
          const isActive = value === option.value;
          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(option.value)}
              className={`min-h-[44px] min-w-[44px] px-3 py-2 text-control font-medium transition-colors ${
                isActive
                  ? "bg-accent text-white"
                  : "text-ink-muted hover:bg-muted-soft hover:text-ink"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function DashboardFilters({
  tab,
  selectedMode,
  activeOnly,
  showSpecific,
  onSetActiveOnly,
  onSetShowSpecific,
}: {
  tab: ResultsTabId;
  selectedMode: "quick" | "standard" | "deep" | null;
  activeOnly: boolean;
  showSpecific: boolean;
  onSetActiveOnly: (value: boolean) => void;
  onSetShowSpecific: (value: boolean) => void;
}) {
  if (tab !== "matches" && tab !== "fingerprint" && tab !== "compass") return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule py-2">
      <DashboardToggle
        label="Status"
        value={activeOnly}
        onChange={onSetActiveOnly}
        options={[
          { value: false, label: "All traditions" },
          { value: true, label: "Active only" },
        ]}
      />
      {tab === "matches" && selectedMode === "quick" && (
        <DashboardToggle
          label="Rank by"
          value={showSpecific}
          onChange={onSetShowSpecific}
          options={[
            { value: true, label: "Traditions" },
            { value: false, label: "Families" },
          ]}
        />
      )}
      <FiltersHelpButton quickMode={tab === "matches" && selectedMode === "quick"} />
    </div>
  );
}
