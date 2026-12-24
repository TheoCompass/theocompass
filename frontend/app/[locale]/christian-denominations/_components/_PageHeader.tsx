"use client";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { DensityToggle } from "./_DensityToggle";
import { BrandMark } from "../../_components/_BrandMark";
const HEADER_ACTION =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-card text-control font-medium transition-colors";
const HEADER_ICON =
  "h-9 w-9 text-ink-soft hover:bg-muted-soft hover:text-ink";
const HEADER_BACK =
  "press h-9 min-w-9 gap-2 border border-rule-strong px-0 text-ink hover:border-accent hover:text-accent-deep sm:px-2.5";
interface PageHeaderProps {
  showRestart?: boolean;
  onLogoClick: () => void;
  onBackClick: () => void;
  onRestartClick: () => void;
  backLabel?: string;
  backAriaLabel?: string;
}
export function PageHeader({
  showRestart = false,
  onLogoClick,
  onBackClick,
  onRestartClick,
  backLabel = "Main page",
  backAriaLabel = "Back to main page",
}: PageHeaderProps) {
  return (
    <header className="chrome-band sticky top-0 z-30">
      <div className="mx-auto flex h-14 w-full max-w-[84rem] items-center gap-2 px-4 md:px-8 lg:px-10">
        <BrandMark onClick={onLogoClick} ariaLabel="TheoCompass home" className="shrink" hideWordmarkAtTiny />

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <DensityToggle />
          {showRestart && (
            <button
              type="button"
              aria-label="Restart quiz"
              title="Restart quiz"
              onClick={onRestartClick}
              className={`${HEADER_ACTION} ${HEADER_ICON}`}
            >
              <RotateCcw aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={onBackClick}
            className={`${HEADER_ACTION} ${HEADER_BACK}`}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">{backLabel}</span>
            <span className="sr-only sm:hidden">{backAriaLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
