"use client";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { PublicSource } from "../_api";
import { Citation } from "./_Citation";
export interface StanceLabelEntry {
  label: string;
  description: string;
  sources?: PublicSource[];
}
export function StanceLabel({ entries }: { entries: StanceLabelEntry[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const plural = entries.length > 1;
  return (
    <div className="mt-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="-ml-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-card px-2 text-control font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
      >
        <span>
          {plural ? `Labels & descriptions (${entries.length})` : "Label & description"}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      <dl id={panelId} hidden={!open} className="mt-2 space-y-3">
        {entries.map((entry, index) => (
          <div key={`${entry.label}-${index}`}>
            <dt className="text-control font-semibold text-ink">{entry.label}</dt>
            {entry.sources !== undefined && entry.sources.length > 0 && (
              <div className="mt-0.5">
                <Citation sources={entry.sources} label={`Citation for ${entry.label}`} />
              </div>
            )}
            {entry.description !== "" && (
              <dd className="mt-0.5 max-w-[62ch] text-control leading-relaxed text-ink-soft">
                {entry.description}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}
