"use client";

import {
  BarChart3,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Tags,
} from "lucide-react";
import { Button, ButtonLink, IconButton } from "../../../_components/_Button";

/**
 * Share — three visual artefacts, each with its own download.
 *
 * The previous version was three identical text rows, so every button looked
 * like it produced the same file. Each card now previews what you get, says who
 * it is for, and downloads only that artefact.
 *
 * On a phone the download is a square at the row's edge rather than a labelled
 * button under the description. The label version wrapped to a second line of
 * the text column, indented past the thumbnail, so it read as a caption on the
 * description instead of an action on the row — and three of them made the list
 * tall enough that the second card fell below the fold.
 *
 * At `md` the labelled button is the card's footer, flush with the card's own
 * edges. It used to sit inside the text column's padding, which left it short of
 * the preview strip above it by 14px on each side: not aligned with the strip,
 * not aligned with the card, a pill floating in white space. Out of the column it
 * spans the card, and the label is what tells three downloads apart.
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
              </div>

              <Button
                size="sm"
                icon={Download}
                loading={artefact.busy}
                onClick={artefact.onDownload}
                aria-live="polite"
                className="hidden md:mt-auto md:inline-flex md:w-full md:rounded-none"
              >
                {artefact.busy ? "Generating" : "Download PNG"}
              </Button>

              <IconButton
                label={
                  artefact.busy
                    ? `Generating the ${artefact.title.toLowerCase()} image`
                    : `Download the ${artefact.title.toLowerCase()} as a PNG`
                }
                icon={artefact.busy ? Loader2 : Download}
                variant="secondary"
                size="sm"
                onClick={artefact.onDownload}
                disabled={artefact.busy}
                aria-busy={artefact.busy || undefined}
                className={`shrink-0 md:hidden${artefact.busy ? " [&_svg]:animate-spin" : ""}`}
              />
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

