"use client";

import { ArrowUpRight, Compass, MoveRight, Zap } from "lucide-react";
import { Heading } from "../../_components/_Heading";
import { Link } from "../../../../i18n/navigation";
import { Button } from "../../_components/_Button";
import { COMMUNITY } from "../../../../lib/site";

interface ModeSelectCardsProps {
  savedMode: string | null;
  onSelectQuick: () => void;
}

/**
 * Entry screen for the quiz.
 *
 * Only the Quick quiz is playable, so it gets one clear panel and one action.
 * The two modes that are not built yet are a short "coming next" strip with a
 * roadmap link — not full-weight cards that compete with the only thing a
 * reader can actually start.
 */
export function ModeSelectCards({ savedMode, onSelectQuick }: ModeSelectCardsProps) {
  const resuming = savedMode === "quick";

  return (
    <div className="w-full max-w-xl">
      <section
        aria-labelledby="quick-quiz-title"
        className="rounded-card border border-rule bg-paper-raised p-6 shadow-plate sm:p-8"
      >
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card border border-accent/40 bg-accent-soft text-accent-ink"
          >
            <Zap className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <p className="meta text-accent-ink">Open now</p>
            <Heading level={2} id="quick-quiz-title" className="mt-1 text-ink">
              Quick quiz
            </Heading>
          </div>
        </div>

        <p className="mt-4 text-body leading-relaxed text-ink-soft">
          A streamlined overview of the most defining Christian doctrines.
        </p>

        <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-rule pt-4 text-control sm:grid-cols-3">
          <div>
            <dt className="meta">Questions</dt>
            <dd className="mt-0.5 font-medium text-ink">30</dd>
          </div>
          <div>
            <dt className="meta">Time</dt>
            <dd className="mt-0.5 font-medium text-ink">About 30 minutes</dd>
          </div>
          <div>
            <dt className="meta">Account</dt>
            <dd className="mt-0.5 font-medium text-ink">Not needed</dd>
          </div>
        </dl>

        <Button
          type="button"
          variant="primary"
          size="md"
          className="mt-6 w-full"
          onClick={onSelectQuick}
        >
          {resuming ? "Resume the quiz" : "Take the quiz"}
          <MoveRight aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        </Button>
        {resuming && (
          <p className="mt-2 text-control text-ink-soft">
            Your previous answers are saved. You can review them at the end.
          </p>
        )}
      </section>

      <section
        aria-labelledby="coming-modes-title"
        className="mt-6 rounded-card border border-rule bg-paper px-4 py-3 text-left sm:px-5"
      >
        <div className="flex items-center gap-2">
          <Compass aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
          <Heading level={2} id="coming-modes-title" size="sub" className="text-ink">
            What&rsquo;s coming next
          </Heading>
        </div>
        <p className="mt-1 text-control leading-relaxed text-ink-soft">
          Standard (60 questions, about 60 minutes) and Deep (125 questions, about two hours) are
          on <Link href="/roadmap" className="font-medium text-accent-ink underline decoration-accent-ink/40 underline-offset-2 hover:decoration-accent-ink">the roadmap</Link>.
        </p>
        <a
          href={COMMUNITY.href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-[44px] items-center gap-1 text-control font-medium text-accent-ink underline decoration-accent-ink/40 underline-offset-2 hover:decoration-accent-ink"
        >
          Follow r/TheoCompass for updates
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        </a>
      </section>
    </div>
  );
}
