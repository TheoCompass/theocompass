"use client";

import { Heading } from "../../_components/_Heading";
import { APP_STAGE } from "../../../../lib/site";
import type { QuizMode } from "../_storage";
import { ModeSelectCards } from "./_ModeSelectCards";

export interface ModeSelectViewProps {
  /** The mode of the quiz already in progress, when there is one. */
  savedMode: QuizMode | null;
  onSelectQuick: () => void;
}

/** First screen of the quiz: pick a depth. Pure presentation. */
export function ModeSelectView({ savedMode, onSelectQuick }: ModeSelectViewProps) {
  return (
    <main id="main-content" className="flex-grow flex flex-col items-center justify-center p-6 max-w-4xl mx-auto animate-fade-in-up">
      <span className="meta">TheoCompass · {APP_STAGE}</span>
      <Heading level={1} size="heading" className="mt-2 mb-3 text-center text-ink">
        How deep do you want to go?
      </Heading>
      <p className="mb-8 max-w-xl text-center text-body leading-relaxed text-ink-soft">
        30 to 120 questions on the doctrines that separate traditions. Progress is saved automatically.
      </p>
      <ModeSelectCards savedMode={savedMode} onSelectQuick={onSelectQuick} />
    </main>
  );
}
