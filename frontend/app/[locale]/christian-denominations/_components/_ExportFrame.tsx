"use client";
import Image from "next/image";
import { forwardRef, type ReactNode } from "react";
import { APP_STAGE, APP_VERSION, formatBuildDate } from "../../../../lib/site";
export interface ExportFrameProps {
  artefact: string;
  modeLabel: string;
  questionCount: number;
  timestamp: string;
  footnote?: string;
  children: ReactNode;
}
const ExportFrame = forwardRef<HTMLDivElement, ExportFrameProps>(function ExportFrame(
  { artefact, modeLabel, questionCount, timestamp, footnote, children },
  ref
) {
  return (
    <div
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
