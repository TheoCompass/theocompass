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
              className="flex items-center gap-3 overflow-hidden rounded-card border border-rule bg-paper-raised p-2.5 md:flex-col md:items-stretch md:gap-0 md:p-0"
            >
              {/* Preview: a strip on desktop, a thumbnail on a phone. Three
                  full cards stacked meant only one download was ever visible. */}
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

                <Button
                  size="sm"
                  icon={Download}
                  loading={artefact.busy}
                  onClick={artefact.onDownload}
                  aria-live="polite"
                  className="mt-1.5 w-auto self-start md:mt-3 md:w-full"
                >
                  {artefact.busy ? "Generating" : "Download PNG"}
                </Button>
              </div>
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

