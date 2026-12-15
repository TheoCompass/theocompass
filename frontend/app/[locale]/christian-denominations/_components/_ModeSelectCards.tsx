"use client";

import { Compass, Microscope, MoveRight, Zap } from "lucide-react";
import { Heading } from "../../_components/_Heading";
import { COMMUNITY } from "../../../../lib/site";

interface ModeSelectCardsProps {
  savedMode: string | null;
  onSelectQuick: () => void;
}

/**
 * The first screen of the quiz.
 *
 * Same language as the rest of the flow: hairline cards, one radius, one
 * elevation rung, and metadata in the small-caps line so the three modes are
 * comparable at a glance instead of three competing colours. The modes that
 * can be started sit on the raised plate and lift on hover; the two that are
 * not built yet recede onto the page ground behind a dashed rule, no shadow.
 *
 * Nothing here is dimmed. Fading the unavailable pair to 70% took their blurb to
 * 3.60:1 and their "Coming soon" line to 2.96:1 — under AA — and a translucent
 * card reads as broken rather than as "not yet". A dashed border, a
 * `text-ink-soft` title and the meta line say it in words that pass.
 *
 * The unavailable pair are real disabled buttons, not `aria-disabled` ones: a
 * control that announces as disabled must not open an alert when pressed. The
 * explanation and the way to hear about the launch sit under the cards instead.
 *
 * The old left rail is gone too: a 2px accent bar as the card's only border made
 * each mode look like a tab glued to the page edge. The primary mode is now a
 * full hairline `border-accent` box with an accent-washed icon plate, which is
 * the same emphasis said in the system's vocabulary.
 */
export function ModeSelectCards({ savedMode, onSelectQuick }: ModeSelectCardsProps) {
  const modes: Array<{
    key: string;
    name: string;
    questions: string;
    minutes: string;
    blurb: string;
    note: string;
    icon: typeof Zap;
    available: boolean;
    onClick?: () => void;
  }> = [
    {
      key: "quick",
      name: "Quick",
      questions: "30 questions",
      minutes: "~30 min",
      blurb: "A streamlined overview of the most defining Christian doctrines.",
      note: "Best for first-timers",
      icon: Zap,
      available: true,
      onClick: onSelectQuick,
    },
    {
      key: "standard",
      name: "Standard",
      questions: "60 questions",
      minutes: "~60 min",
      blurb: "The recommended TheoCompass experience.",
      note: "Balanced",
      icon: Compass,
      available: false,
    },
    {
      key: "deep",
      name: "Deep",
      questions: "120 questions",
      minutes: "~120 min",
      blurb: "The ultimate theological audit.",
      note: "Deep dive",
      icon: Microscope,
      available: false,
    },
  ];

  return (
    <>
      <div className="grid w-full grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
      {modes.map((mode) => {
        const Icon = mode.icon;
        const isPrimary = mode.key === "quick";

        return (
          <button
            key={mode.key}
            type="button"
            onClick={mode.onClick}
            disabled={!mode.available}
            className={`flex items-center gap-3 rounded-card border p-4 text-left transition-colors md:flex-col md:items-stretch md:gap-0 md:p-6 ${
              isPrimary
                ? "lift border-accent bg-paper-raised shadow-plate hover:bg-accent-soft/40"
                : mode.available
                  ? "lift border-rule bg-paper-raised shadow-plate hover:border-rule-strong hover:bg-cerulean-50"
                  : "cursor-not-allowed border-dashed border-rule-strong bg-paper"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-card border ${
                isPrimary
                  ? "border-accent/40 bg-accent-soft text-accent-ink"
                  : mode.available
                    ? "border-rule bg-paper text-ink-muted"
                    : "border-rule bg-paper-raised text-ink-muted"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
            </span>

            <div className="min-w-0 flex-1 md:mt-4 md:flex md:flex-col">
              <div className="flex items-baseline justify-between gap-2">
                {/* An h2, so `heading` is the step the ladder assigns it — the
                    same 28px as the page h1 above. The scale has no rung
                    between 13 and 28, so the alternatives are both worse: an
                    11–13px name would sit under its own blurb and under the
                    meta line that follows it, and `display` belongs to the
                    landing hero alone ("once per site" in DESIGN_SYSTEM.md) —
                    the quiz's other two h1s, the question and the walkthrough,
                    are `heading`. The screen's hierarchy is carried by the
                    eyebrow, the centring and the icon plate instead. */}
                <Heading
                  level={2}
                  className={isPrimary ? "text-ink" : "text-ink-soft"}
                >
                  {mode.name}
                </Heading>
                <span className="meta num md:hidden">{mode.questions}</span>
              </div>

              {/* Phone shows one line of orientation so all three modes fit on
                  screen; from sm up the full blurb has room. */}
              <p className="mt-1 hidden text-body leading-relaxed text-ink-soft sm:block">
                {mode.blurb}
              </p>

              {/* The rule and both footer lines travel as one block, so the
                  three meta rows share a baseline even though only Quick
                  carries a second line under it. */}
              <div className="mt-1 md:mt-auto md:border-t md:border-rule md:pt-3">
                <div className="meta flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="num hidden md:inline">{mode.questions}</span>
                  <span aria-hidden="true" className="hidden text-rule-strong md:inline">
                    /
                  </span>
                  <span className="num">{mode.minutes}</span>
                  <span aria-hidden="true" className="text-rule-strong">
                    /
                  </span>
                  <span>{mode.available ? mode.note : "Coming soon"}</span>
                </div>

                {isPrimary && (
                  <span className="meta mt-1 hidden text-accent-ink sm:block">
                    {savedMode === "quick" ? "Resume where you left off" : "Start here"}
                  </span>
                )}
              </div>
            </div>

            <MoveRight
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 md:hidden ${
                isPrimary ? "text-accent-ink" : "text-ink-muted"
              }`}
              strokeWidth={1.75}
            />
          </button>
        );
      })}
      </div>
      <p className="mt-4 text-body leading-relaxed text-ink-soft">
        Standard and Deep are not open yet.{" "}
        <a
          href={COMMUNITY.href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent-ink underline decoration-accent-ink/40 underline-offset-2 hover:decoration-accent-ink"
        >
          Follow r/TheoCompass for updates
        </a>
        .
      </p>
    </>
  );
}
