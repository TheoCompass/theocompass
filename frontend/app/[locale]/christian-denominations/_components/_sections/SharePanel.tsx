"use client";
import {
  BarChart3,
  Download,
  ExternalLink,
  Image as ImageIcon,
  ListChecks,
  RefreshCw,
  Tags,
} from "lucide-react";
import { Button, ButtonLink } from "../../../_components/_Button";
import { Heading } from "../../../_components/_Heading";
export function SharePanel({
  isExporting,
  isExportingLabels,
  isExportingFingerprint,
  onDownloadImage,
  onDownloadLabels,
  onDownloadFingerprint,
  onRetake,
  onReviewAnswers,
  canReviewAnswers,
  isReviewing,
  reviewError,
}: {
  isExporting: boolean;
  isExportingLabels: boolean;
  isExportingFingerprint: boolean;
  onDownloadImage: () => void;
  onDownloadLabels: () => void;
  onDownloadFingerprint: () => void;
  onRetake: () => void;
  onReviewAnswers: () => void;
  canReviewAnswers: boolean;
  isReviewing: boolean;
  reviewError: string | null;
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
        <Heading level={2} className="text-ink">Keep and share your results</Heading>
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
              className="lift card shadow-plate flex items-center gap-3 overflow-hidden p-2.5 md:flex-col md:items-stretch md:gap-0 md:p-0"
            >
              {/* A row on a phone — thumbnail, words, download at the right edge
                  — and a stacked card from `md`: the preview strip spans the top
                  so each file is recognisable at a glance. */}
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
                <Heading level={3} size="sub">
                  {artefact.title}
                </Heading>
                <p className="mt-0.5 text-body leading-snug text-ink-soft md:mt-1.5 md:flex-1 md:leading-relaxed">
                  {artefact.what}
                </p>
              </div>

              <Button
                size="sm"
                icon={Download}
                loading={artefact.busy}
                onClick={artefact.onDownload}
                aria-live="polite"
                aria-label={
                  artefact.busy
                    ? `Generating ${artefact.title} PNG`
                    : `Download PNG: ${artefact.title}`
                }
                className="shrink-0 md:mt-auto md:w-full md:rounded-none"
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
        {canReviewAnswers && (
          <Button
            variant="secondary"
            icon={ListChecks}
            onClick={onReviewAnswers}
            loading={isReviewing}
            disabled={isReviewing}
          >
            Review answers
          </Button>
        )}
        <Button variant="secondary" icon={RefreshCw} onClick={onRetake}>
          Retake from scratch
        </Button>
        <ButtonLink variant="ghost" href="/denominations">
          Browse all traditions
        </ButtonLink>
      </div>
      {reviewError && (
        <p role="alert" className="mt-3 text-body text-punch-700">
          {reviewError}
        </p>
      )}
    </div>
  );
}
