"use client";

import { useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Button, IconButton } from "../../_components/_Button";
import { Dialog } from "../../_components/_Dialog";
import { Heading } from "../../_components/_Heading";

/**
 * The quiz screen's reference card.
 *
 * The screen used to explain itself in place: a shortcut bar above the first
 * question, a consequence paragraph under the fallback card, and a tolerance
 * description beside the slider. Read together they buried the question. The
 * parts worth keeping wait behind one control in the meta row, where a reader
 * can ask for them without the page volunteering them.
 *
 * Nothing here changes an answer. The dialog is reference, not a step.
 */
export function QuizHelpButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <IconButton
        label="How this screen works"
        icon={CircleHelp}
        size="sm"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      />

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        eyebrow="Reference"
        title="How this screen works"
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          <section>
            <Heading level={3} size="label">Choosing</Heading>
            <p className="mt-2">
              Pick the closest answer.{" "}
              <span className="font-medium text-ink">Context</span> opens a
              definition without selecting it.
            </p>
            <p className="mt-2">
              <span className="font-medium text-ink">Hold more than one?</span>{" "}
              allows up to three answers on this question only.
            </p>
          </section>

          <section>
            <Heading level={3} size="label">When it doesn&rsquo;t fit</Heading>
            <dl className="mt-2 space-y-2">
              <div>
                <dt className="font-medium text-ink">None of the above</dt>
                <dd>The question applies, but no option fits.</dd>
              </div>
              <div>
                <dt className="font-medium text-ink">
                  This question doesn&rsquo;t apply to me
                </dt>
                <dd>It is outside your beliefs.</dd>
              </div>
              <div>
                <dt className="font-medium text-punch-ink">
                  I reject the question
                </dt>
                <dd>The premise itself is wrong.</dd>
              </div>
            </dl>
            <p className="mt-3">
              The two neutral doors record no position, so you stay out of the
              scoring on that topic. Rejecting the premise is recorded, and
              traditions that affirm the question match you less closely.
            </p>
            <p className="mt-2">
              Choosing one fades the other options and hides the sliders. Pick
              an answer again — or press the same door once more — to clear it.
            </p>
          </section>

          <section>
            <Heading level={3} size="label">Sliders</Heading>
            <p className="mt-2">
              <span className="font-medium text-ink">How sure are you?</span> sets
              certainty.{" "}
              <span className="font-medium text-ink">
                How many views are acceptable?
              </span>{" "}
              sets tolerance. The defaults are fine.
            </p>
          </section>

          <section>
            <Heading level={3} size="label">Keyboard</Heading>
            <p className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-2">
              <Kbd>1</Kbd>–<Kbd>4</Kbd> select · <Kbd>Enter</Kbd> continue ·{" "}
              <Kbd>N</Kbd> none of the above.
            </p>
          </section>
        </div>
      </Dialog>
    </>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="meta inline-block rounded-card border border-rule-strong bg-paper-raised px-1 py-0.5">
      {children}
    </kbd>
  );
}
