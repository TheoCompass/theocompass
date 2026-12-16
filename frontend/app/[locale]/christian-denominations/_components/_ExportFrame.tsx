"use client";

import Image from "next/image";
import { forwardRef, type ReactNode } from "react";
import { APP_STAGE, APP_VERSION, formatBuildDate } from "../../../../lib/site";

/**
 * The chrome every download wears.
 *
 * Three exports were three dialects: one navy masthead tinted punch, one
 * purple, one sage, each with a no-op `from-ink via-ink to-ink` gradient, a
 * `border-b-4` in that hue, a shadowed circular logo and a radial wash. The hue
 * carried nothing - the report's name already says which report it is - and
 * three colours for one product is the opposite of "recognisably us".
 *
 * The masthead is now the same `chrome-band` the in-app header uses, so a
 * download looks like a photograph of the instrument rather than a flyer. The
 * footer stays navy, because a report wants a heavy close, but its type is set
 * in cerulean tints: the old `text-ink-muted` on navy measured 2.2:1, i.e. the
 * line "Built for informed decision" was invisible in every file we shipped.
 */
export interface ExportFrameProps {
  /** The report's own name, printed under the wordmark. */
  artefact: string;
  modeLabel: string;
  questionCount: number;
  timestamp: string;
  /** One line above the timestamp, e.g. which filter the export reflects. */
  footnote?: string;
  children: ReactNode;
}

const ExportFrame = forwardRef<HTMLDivElement, ExportFrameProps>(function ExportFrame(
  { artefact, modeLabel, questionCount, timestamp, footnote, children },
  ref
) {
  return (
    <div
      /* Clipped, not absent, and not parked off to the side.
         html2canvas-pro has to lay the report out to rasterise it, and it
         measures the clone in document coordinates: the crop is the frame's own
         box, so the frame has to sit at the origin of the document. A 960px
         frame at `left: -9999px` is measured 9999px outside the box the capture
         asked for, and prints as nothing at all. Moving it into the flow for the
         duration of a capture (the old shuffle) fixed the geometry but laid a
         desktop-width report into a phone-width page: the page grew and jumped,
         every `ResizeObserver` in the chart re-measured mid-capture, and the
         report flashed on screen. A `fixed` box of zero size with
         `overflow: hidden` gets the layout with none of the paint, no page
         growth and no scroll, which leaves the frame at the document origin for
         every capture.
         `inert`/`aria-hidden` stay for the reason they were added: top of the
         DOM, not top of the page. Left in the tree, those headings gave the
         results view a second (invisible) h1 and shipped focusable links with
         no visual counterpart. */
      inert
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden"
    >
      <div ref={ref} className="w-[960px] overflow-hidden bg-paper-raised font-sans text-ink">
        {/* ─── MASTHEAD ─── */}
        <header className="chrome-band px-10 py-5">
          <div className="flex items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <Image
                src="/logo.png"
                alt=""
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-card object-contain"
              />
              <div>
                <p className="font-display text-heading font-semibold leading-none text-ink">TheoCompass</p>
                <p className="meta mt-1">{artefact}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="meta">{modeLabel}</p>
              <p className="meta mt-1">
                {questionCount} questions
              </p>
            </div>
          </div>
        </header>

        {children}

        {/* ─── FOOTER ───
            Light, because the product's own footer is light: the navy band made
            the download look like a different product, and it also meant every
            line needed a second colour decision (the old one, in ink-muted on
            navy, measured 2.2:1 - i.e. invisible). Same order and wording as the
            landing footer: verse, then the project line, then the colophon. */}
        <footer className="border-t border-rule bg-paper px-10 py-6 text-center">
          <p className="verse text-body leading-snug text-ink-soft">
            &ldquo;He is before all things, and in him all things hold together.&rdquo; &ndash;
            Colossians 1:17
          </p>
          <p className="mt-3 text-meta text-ink-muted">Built for informed decisions, not persuasion.</p>
          {footnote && <p className="mt-1 text-meta text-ink-muted">{footnote}</p>}
          <div className="mx-auto my-3 h-px w-12 bg-rule-strong" />
          <p className="meta">
            TheoCompass {APP_VERSION} · {APP_STAGE} · build {formatBuildDate()}
          </p>
          <p className="meta mt-1">
            theocompass.com · Generated {timestamp}
          </p>
        </footer>
      </div>
    </div>
  );
});

export default ExportFrame;
