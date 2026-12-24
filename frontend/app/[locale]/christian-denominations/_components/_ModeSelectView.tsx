"use client";
import { Heading } from "../../_components/_Heading";
import { APP_STAGE } from "../../../../lib/site";
import type { QuizMode } from "../_storage";
import { ModeSelectCards } from "./_ModeSelectCards";
export interface ModeSelectViewProps {
  savedMode: QuizMode | null;
  onSelectQuick: () => void;
}
export function ModeSelectView({ savedMode, onSelectQuick }: ModeSelectViewProps) {
  return (
    <main
      id="main-content"
      className="mx-auto flex max-w-3xl flex-grow animate-fade-in-up flex-col items-center justify-center px-6 py-12"
    >
      <span className="meta">TheoCompass · {APP_STAGE}</span>
      <Heading level={1} size="heading" className="mt-2 mb-3 text-center text-ink">
        {savedMode === "quick" ? "Pick up where you left off." : "Find your theological alignment."}
      </Heading>
      <p className="mb-8 max-w-xl text-center text-body leading-relaxed text-ink-soft">
        The Quick quiz: 30 questions on the doctrines that separate traditions, about 30 minutes.
        No account needed, and progress is saved automatically.
      </p>
      <ModeSelectCards savedMode={savedMode} onSelectQuick={onSelectQuick} />
    </main>
  );
}
