"use client";

import {
  BarChart3,
  Download,
  ExternalLink,
  Image as ImageIcon,
  RefreshCw,
  Tags,
} from "lucide-react";
import { Button, ButtonLink } from "../../../_components/_Button";

/**
 * Share — three visual artefacts, each with its own download.
 *
 * The previous version was three identical text rows, so every button looked
 * like it produced the same file. Each card now previews what you get, says who
 * it is for, and downloads only that artefact.
 *
 * One download per card, at every width, and it is the card's footer: full width,
 * square, flush with the card's own edges. It used to sit inside the text
 * column's padding, which left it short of the preview strip above it by 14px on
 * each side — aligned with neither the strip nor the card, a pill floating in
 * white space.
 *
 * A phone used to get a second, square icon button at the row's edge instead,
 * with the labelled one reserved for `md` and up. Both showed: `hidden` cannot
 * switch off the button's own `inline-flex`, because the two are one class deep
 * each and Tailwind emits `hidden` before `inline-flex`, so the base recipe won —
 * a navy pill beside a white square, the same action twice in one row.
 *
 * The label is the action only — "Download PNG", never the artefact's name. The
 * card's heading sits directly above it, so naming the topic in the button would
 * say it twice.
 */
export function SharePanel({
  isExporting,
  isExportingLabels,
  isExportingFingerprint,
  onDownloadImage,
  onDownloadLabels,
  onDownloadFingerprint,
  onRetake,
}: {
  isExporting: boolean;
  isExportingLabels: boolean;
  isExportingFingerprint: boolean;
  onDownloadImage: () => void;
  onDownloadLabels: () => void;
  onDownloadFingerprint: () => void;
  onRetake: () => void;
}) {
  const artefacts = [
    {
      key: "summary",
      title: "Match summary",
      what: "Your #1 tradition, the runners-up and the compass in one square image.",
      icon: ImageIcon,
      busy: isExporting,
      onDownload: onDownloadImage,
      accent: "bg-punch",
      tint: "bg-punch-soft",
    },
    {
      key: "fingerprint",
      title: "Fingerprint",
      what: "All 14 axes, your position on each one, printed as a single chart.",
      icon: BarChart3,
      busy: isExportingFingerprint,
      onDownload: onDownloadFingerprint,
      accent: "bg-cerulean-600",
      tint: "bg-cerulean-100",
    },
    {
      key: "labels",
      title: "Belief labels",
      what: "Every theological label your answers produced, grouped and weighted.",
      icon: Tags,
      busy: isExportingLabels,
      onDownload: onDownloadLabels,
      accent: "bg-cerulean-900",
      tint: "bg-cerulean-100",
    },
  ];

  return (
    <div className="animate-fade-in">
      <div className="border-b border-rule pb-2">
        <h2 className="font-display text-heading text-ink">Keep and share your results</h2>
        <p className="mt-0.5 text-body text-ink-soft">
          Three separate images. Pick the one you need — nothing is uploaded.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-3 md:gap-3">
        {artefacts.map((artefact) => {
          const Icon = artefact.icon;

          return (
            <div
              key={artefact.key}
              className="flex flex-col overflow-hidden rounded-card border border-rule bg-paper-raised"
            >
              {/* A row on a phone, a card at md: the row is what keeps three
                  downloads inside one screen, and the preview strip on top is
                  what makes each file recognisable at a glance. */}
              <div className="flex flex-1 items-center gap-3 p-2.5 md:flex-col md:items-stretch md:gap-0 md:p-0">
                <div
                  className={`relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-card border border-rule md:h-20 md:w-full md:rounded-none md:border-0 md:border-b ${artefact.tint}`}
                >
                  <Icon
                    aria-hidden="true"
                    className="h-5 w-5 text-cerulean-900 md:h-6 md:w-6"
                    strokeWidth={1.5}
                  />
                  <span className={`absolute inset-x-0 bottom-0 h-[3px] ${artefact.accent}`} />
                </div>

                <div className="min-w-0 flex-1 md:flex md:flex-col md:p-3.5">
                  <h3 className="text-control font-semibold text-ink">
                    {artefact.title}
                  </h3>
                  <p className="mt-0.5 line-clamp-2 text-meta leading-snug text-ink-soft md:mt-1.5 md:line-clamp-none md:flex-1 md:text-control md:leading-relaxed">
                    {artefact.what}
                  </p>
                </div>
              </div>

              <Button
                size="sm"
                icon={Download}
                loading={artefact.busy}
                onClick={artefact.onDownload}
                aria-live="polite"
                className="w-full shrink-0 rounded-none"
              >
                {artefact.busy ? "Generating" : "Download PNG"}
              </Button>
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <ButtonLink
          variant="secondary"
          href="https://www.reddit.com/r/TheoCompass/submit/?type=IMAGE"
          target="_blank"
          rel="noreferrer"
          icon={ExternalLink}
          iconPosition="end"
        >
          Post on r/TheoCompass
        </ButtonLink>
        <Button variant="secondary" icon={RefreshCw} onClick={onRetake}>
          Retake the quiz
        </Button>
      </div>
    </div>
  );
}

