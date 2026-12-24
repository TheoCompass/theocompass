import type { Dispatch, SetStateAction } from "react";
import { Button } from "../../_components/_Button";
import {
  CERTAINTY_LABELS,
  CERTAINTY_SHORT,
  MAX_MULTI_SELECT,
  TOLERANCE_LABELS,
  TOLERANCE_SHORT,
  TOLERANCE_DESCRIPTIONS,
} from "../_constants";
import { ChoiceCard } from "./_ChoiceCard";
import { SILENCE_COPY, SilenceCard } from "./_SilenceCard";
import { AxisSlider } from "./_QuizQuestionView";
export const TUTORIAL_SAMPLE = {
  question: "Which statement best describes your understanding of the Godhead?",
  options: [
    {
      id: "GOD_01_A01",
      text: "One God existing as three distinct, co-equal persons",
      desc: "God is one being in three co-equal, co-eternal, and consubstantial persons: Father, Son, and Holy Spirit.",
    },
    {
      id: "GOD_01_A02",
      text: "One God who plays three different roles or modes",
      desc: "God is one person who has manifested in three different modes or roles: Father, Son, and Holy Spirit.",
    },
    {
      id: "GOD_01_A03",
      text: "Two divine persons (Father & Son); the Spirit is power",
      desc: "The Godhead consists of two co-eternal persons, the Father and the Son, while the Holy Spirit is God's power or influence.",
    },
  ],
} as const;
export type TutorialSilence = "none" | "apathetic" | "hostile" | null;
export interface InstructionDemoState {
  choice: string | null;
  setChoice: Dispatch<SetStateAction<string | null>>;
  multiSelect: boolean;
  setMultiSelect: (value: boolean) => void;
  multiChoices: string[];
  toggleMultiChoice: (answerId: string) => void;
  disableMultiSelect: () => void;
  infoOpen: string | null;
  setInfoOpen: Dispatch<SetStateAction<string | null>>;
  certainty: number;
  setCertainty: Dispatch<SetStateAction<number>>;
  tolerance: number;
  setTolerance: Dispatch<SetStateAction<number>>;
  silence: TutorialSilence;
  toggleSilence: (next: "none" | "apathetic" | "hostile") => void;
}
export function buildInstructionSteps(demo: InstructionDemoState) {
  return [
    {
      title: "Choose an answer",
      content: (
        <div>
          <p className="text-body leading-relaxed text-ink-soft">
            Pick the answer closest to what you hold.{" "}
            <strong className="font-semibold text-ink">Context</strong> opens a
            definition without selecting it.
          </p>
          <div className="well mt-4 p-4">
            <p className="meta">Sample from the quiz</p>
            <p className="mt-2 text-body font-semibold text-ink">
              {TUTORIAL_SAMPLE.question}
            </p>
            <div
              role="radiogroup"
              aria-label="Sample answers"
              className="mt-4 flex flex-col gap-2"
            >
              {TUTORIAL_SAMPLE.options.map((option) => (
                <ChoiceCard
                  key={option.id}
                  title={option.text}
                  selected={demo.choice === option.id}
                  onSelect={() =>
                    demo.setChoice((current) =>
                      current === option.id ? null : option.id,
                    )
                  }
                  info={option.desc}
                  infoOpen={demo.infoOpen === option.id}
                  onToggleInfo={() =>
                    demo.setInfoOpen((current) =>
                      current === option.id ? null : option.id,
                    )
                  }
                  stackInfoOnMobile
                />
              ))}
            </div>
            <p
              role="status"
              aria-live="polite"
              className="mt-3 text-body leading-snug text-ink-muted"
            >
              {demo.choice
                ? "Selected. Context can open and close without changing that."
                : "Try a card and its Context link."}
            </p>
          </div>
        </div>
      ),
    },
    {
      title: "Hold more than one",
      content: (
        <div>
          <p className="text-body leading-relaxed text-ink-soft">
            One answer scores sharpest. If more than one fits, press{" "}
            <strong className="font-semibold text-ink">Hold more than one?</strong>{" "}
            and pick up to {MAX_MULTI_SELECT}. It lasts for this question only.
          </p>
          <div className="well mt-4 p-4">
            <p className="meta">Sample from the quiz</p>
            <p className="mt-2 text-body font-semibold text-ink">
              {TUTORIAL_SAMPLE.question}
            </p>
            {/* Position matches the real screen: above the list. */}
            <div className="mt-3 flex min-h-10 flex-wrap items-center justify-between gap-2">
              {demo.multiSelect ? (
                <>
                  <p className="meta num" aria-live="polite">
                    {demo.multiChoices.length} / {MAX_MULTI_SELECT} selected
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={demo.disableMultiSelect}
                  >
                    Back to one
                  </Button>
                </>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  className="ml-auto"
                  onClick={() => demo.setMultiSelect(true)}
                >
                  Hold more than one?
                </Button>
              )}
            </div>
            <div
              role={demo.multiSelect ? "group" : "radiogroup"}
              aria-label="Sample answers"
              className="mt-2 flex flex-col gap-2"
            >
              {TUTORIAL_SAMPLE.options.map((option) => {
                const isChosen = demo.multiChoices.includes(option.id);
                return (
                  <ChoiceCard
                    key={option.id}
                    title={option.text}
                    mode={demo.multiSelect ? "multi" : "single"}
                    selected={isChosen}
                    disabled={
                      demo.multiSelect &&
                      !isChosen &&
                      demo.multiChoices.length >= MAX_MULTI_SELECT
                    }
                    onSelect={() => demo.toggleMultiChoice(option.id)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      ),
    },
    {
      title: "Say how you hold it",
      content: (
        <div>
          <p className="text-body leading-relaxed text-ink-soft">
            After you choose an answer, two sliders appear. Both have sensible
            defaults, so you can continue without moving them. These are live
            — drag them.
          </p>
          <div className="well mt-4 p-4">
            <AxisSlider
              legend="How sure are you?"
              labels={CERTAINTY_LABELS}
              shortLabels={CERTAINTY_SHORT}
              value={demo.certainty}
              onChange={demo.setCertainty}
            />
            <div className="rule my-6" />
            <AxisSlider
              legend="How many views are acceptable?"
              labels={TOLERANCE_LABELS}
              shortLabels={TOLERANCE_SHORT}
              value={demo.tolerance}
              onChange={demo.setTolerance}
              hint={TOLERANCE_DESCRIPTIONS[demo.tolerance]}
            />
          </div>
        </div>
      ),
    },
    {
      title: "If nothing fits",
      content: (
        <div>
          <p className="text-body leading-relaxed text-ink-soft">
            Three ways to say the question doesn&rsquo;t fit.{" "}
            <strong className="font-semibold text-ink">None of the above</strong>{" "}
            is the last row of the answer list; the two cards below it handle
            the question itself rather than the options.
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <div>
              <p className="meta mb-2">In the answer list</p>
              <div role="radiogroup" aria-label="None of the above">
                <ChoiceCard
                  title="None of the above"
                  selected={demo.silence === "none"}
                  quiet={demo.silence !== null}
                  onSelect={() => demo.toggleSilence("none")}
                  className="hover:-translate-y-px motion-reduce:hover:translate-y-0"
                />
              </div>
            </div>
            <div>
              <p className="meta mb-2">Below the list</p>
              <div
                role="radiogroup"
                aria-label="Question relevance"
                className="flex flex-col gap-2"
              >
                <SilenceCard
                  title={SILENCE_COPY.apathetic.title}
                  description={SILENCE_COPY.apathetic.description}
                  selected={demo.silence === "apathetic"}
                  tone="apathetic"
                  quiet={demo.silence !== null}
                  onSelect={() => demo.toggleSilence("apathetic")}
                />
                <SilenceCard
                  title={SILENCE_COPY.hostile.title}
                  description={SILENCE_COPY.hostile.description}
                  selected={demo.silence === "hostile"}
                  tone="hostile"
                  quiet={demo.silence !== null}
                  onSelect={() => demo.toggleSilence("hostile")}
                />
              </div>
            </div>
          </div>
        </div>
      ),
    },
  ];
}
