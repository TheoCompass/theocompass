"use client";
import { useEffect, useSyncExternalStore } from "react";
const ORDER = ["compact", "regular", "comfortable"] as const;
export type Density = (typeof ORDER)[number];
const STORAGE_KEY = "theocompass:density";
const LABELS: Record<Density, string> = {
  compact: "Small",
  regular: "Normal",
  comfortable: "Large",
};
const GLYPH_SIZE: Record<Density, string> = {
  compact: "text-micro",
  regular: "text-meta",
  comfortable: "text-control",
};
function isDensity(value: string | null): value is Density {
  return value === "compact" || value === "regular" || value === "comfortable";
}
function apply(density: Density) {
  document.documentElement.dataset.density = density;
  try {
    window.localStorage.setItem(STORAGE_KEY, density);
  } catch {
  }
}
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-density"],
  });
  return () => observer.disconnect();
}
function getSnapshot(): Density {
  const value = document.documentElement.dataset.density ?? null;
  return isDensity(value) ? value : "regular";
}
function getServerSnapshot(): Density {
  return "regular";
}
export function initDensity(): Density {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  const initial: Density = isDensity(saved) ? saved : "regular";
  apply(initial);
  return initial;
}
export function DensityToggle({ className = "" }: { className?: string }) {
  const density = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    if (!document.documentElement.dataset.density) initDensity();
  }, []);
  return (
    <div
      role="group"
      aria-label="Text size"
      className={`flex items-stretch divide-x divide-accent/30 overflow-hidden rounded-card border border-accent/60 bg-accent-soft ${className}`}
    >
      {ORDER.map((option) => {
        const isActive = option === density;
        return (
          <button
            key={option}
            type="button"
            onClick={() => apply(option)}
            aria-pressed={isActive}
            aria-label={`Text size: ${LABELS[option]}`}
            title={`Text size: ${LABELS[option]}`}
            className={`flex h-9 min-w-7 items-center justify-center px-1.5 transition-colors active:scale-95 sm:h-8 sm:min-w-8 ${
              isActive
                ? "bg-accent text-white"
                : "text-accent-ink hover:bg-accent/15 hover:text-accent-deep"
            }`}
          >
            <span aria-hidden="true" className={`leading-none ${GLYPH_SIZE[option]}`}>
              A
            </span>
          </button>
        );
      })}
    </div>
  );
}
