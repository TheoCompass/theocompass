"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { Button } from "../../_components/_Button";
import { Heading } from "../../_components/_Heading";
import { Shell } from "./_Shell";
import { SegmentedTabs } from "./_SegmentedTabs";
import { MatchesPanel } from "./_sections/MatchesPanel";
import { RunnerUpList } from "./_sections/RunnerUpList";
import { FingerprintPanel } from "./_sections/FingerprintPanel";
import { CompassPanel } from "./_sections/CompassPanel";
import { LabelsPanel } from "./_sections/LabelsPanel";
import { SharePanel } from "./_sections/SharePanel";
import { uniqueLabels, type Label } from "../TheologicalLabelCloud";
import { formatMatchScore, type CoordsMap, type RankedFamily } from "../_helpers";
import type { DenominationMatch } from "../_types";
import type { CoordinateRow } from "../../../../lib/api-types";
import type { FamilyMetaMap } from "../../../../lib/compass-data";
import type { ResultsTabId } from "./_sections/_panelTypes";
import {
  RUNNER_UP_PAGE_SIZE,
  RESULTS_TABS,
  RESULTS_TAB_IDS,
  buildRunnerUps,
  enrichResults,
  pickSelection,
  resolveFamilyMatches,
  resolveResultsTab,
  subscribeToLocation,
} from "./_results-dashboard-helpers";
import { DashboardFilters } from "./_results-dashboard-filters";
export interface ResultsDashboardProps {
  results: DenominationMatch[];
  familyMatches: RankedFamily[];
  userCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
  selectedMode: "quick" | "standard" | "deep" | null;
  isCalculating: boolean;
  calcError: { heading: string; message: string } | null;
  onRetryResults: () => void;
  onBackToQuiz: () => void;
  onReviewAnswers: () => void;
  canReviewAnswers: boolean;
  isReviewing: boolean;
  reviewError: string | null;
  showSpecific: boolean;
  activeOnly: boolean;
  compareDenomId: string | null;
  expandedAxis: string | null;
  allCoordinates: CoordsMap;
  coordinateRows: CoordinateRow[] | null;
  familyMeta: FamilyMetaMap;
  isExporting: boolean;
  isExportingLabels: boolean;
  isExportingFingerprint: boolean;
  exportError: string | null;
  onSetShowSpecific: (val: boolean) => void;
  onSetActiveOnly: (val: boolean) => void;
  onSetCompareDenomId: (id: string | null) => void;
  onSetExpandedAxis: (axis: string | null) => void;
  xAxis: string;
  yAxis: string;
  onSetXAxis: (key: string) => void;
  onSetYAxis: (key: string) => void;
  onDownloadImage: () => void | Promise<unknown>;
  onDownloadLabels: () => void;
  onDownloadFingerprint: () => void;
  onOpenRecord: (href: string, label: string) => void;
  onRetake: () => void;
}
export function ResultsDashboard({
  results,
  familyMatches,
  userCoords,
  userTolerance,
  userCertainty,
  userLabels,
  selectedMode,
  isCalculating,
  calcError,
  onRetryResults,
  onBackToQuiz,
  onReviewAnswers,
  canReviewAnswers,
  isReviewing,
  reviewError,
  showSpecific,
  activeOnly,
  compareDenomId,
  expandedAxis,
  allCoordinates,
  coordinateRows,
  familyMeta,
  isExporting,
  isExportingLabels,
  isExportingFingerprint,
  exportError,
  onSetShowSpecific,
  onSetActiveOnly,
  onSetCompareDenomId,
  onSetExpandedAxis,
  xAxis,
  yAxis,
  onSetXAxis,
  onSetYAxis,
  onDownloadImage,
  onDownloadLabels,
  onDownloadFingerprint,
  onOpenRecord,
  onRetake,
}: ResultsDashboardProps) {
  const tabParam = useSyncExternalStore(
    subscribeToLocation,
    () => new URLSearchParams(window.location.search).get("tab") ?? "",
    () => "",
  );
  const tab: ResultsTabId = resolveResultsTab(tabParam);
  useEffect(() => {
    if (tabParam === "" || RESULTS_TAB_IDS.includes(tabParam as ResultsTabId)) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url.toString());
    window.dispatchEvent(new Event("popstate"));
  }, [tabParam]);
  const [showAll, setShowAll] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const selectTab = (next: ResultsTabId) => {
    const url = new URL(window.location.href);
    if (next === "matches") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url.toString());
    window.dispatchEvent(new Event("popstate"));
  };
  const userCoordsWithDerived: Record<string, number> = {
    ...userCoords,
    tolerance: userTolerance,
    certainty: userCertainty,
  };
  const uniqueLabelCount = useMemo(() => uniqueLabels(userLabels).length, [userLabels]);
  const familyMatchesFiltered = useMemo(
    () => resolveFamilyMatches(activeOnly, familyMatches, allCoordinates),
    [activeOnly, familyMatches, allCoordinates],
  );
  const displayFamilies =
    selectedMode === "quick" && !showSpecific && familyMatchesFiltered.length > 0;
  const listResults = useMemo(
    () => enrichResults(results, allCoordinates, activeOnly),
    [results, allCoordinates, activeOnly],
  );
  const total = displayFamilies ? familyMatchesFiltered.length : listResults.length;
  const listLabel = displayFamilies ? "families" : "traditions";
  const selection = useMemo(
    () => pickSelection(displayFamilies, familyMatchesFiltered, listResults),
    [displayFamilies, familyMatchesFiltered, listResults],
  );
  const runnerUps = useMemo(
    () => buildRunnerUps(displayFamilies, familyMatchesFiltered, listResults, showAll),
    [displayFamilies, familyMatchesFiltered, listResults, showAll],
  );
  const compareName =
    compareDenomId !== null ? allCoordinates.get(compareDenomId)?.name : undefined;
  const download = {
    matches: { label: "Download matches", run: onDownloadImage, busy: isExporting },
    fingerprint: { label: "Download fingerprint", run: onDownloadFingerprint, busy: isExportingFingerprint },
    compass: { label: "Download summary", run: onDownloadImage, busy: isExporting },
    labels: { label: "Download labels", run: onDownloadLabels, busy: isExportingLabels },
    share: { label: "Download summary", run: onDownloadImage, busy: isExporting },
  }[tab];
  if (isCalculating) {
    return (
      <Shell width="reading">
        <div role="status" aria-live="polite" className="py-10 md:py-16">
          <p className="meta editorial-kicker text-ink-soft">Calculating alignment…</p>
          <div
            aria-hidden="true"
            className="editorial-panel mt-5 p-5 md:p-8"
          >
            <div className="flex items-center gap-5">
              <div className="skeleton-bar h-20 w-20 shrink-0" />
              <div className="min-w-0 flex-1 space-y-3">
                <div className="skeleton-bar h-2.5 w-24 max-w-full" />
                <div className="skeleton-bar h-7 w-3/4 max-w-full" />
                <div className="skeleton-bar h-2.5 w-1/2 max-w-full" />
              </div>
            </div>
            <div className="mt-7 grid grid-cols-2 gap-4 border-t border-rule pt-5 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="space-y-2.5">
                  <div className="skeleton-bar h-2 w-16 max-w-full" />
                  <div className="skeleton-bar h-4 w-24 max-w-full" />
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 skeleton-block h-28 w-full" />
        </div>
      </Shell>
    );
  }
  if (calcError && results.length === 0) {
    return (
      <Shell width="reading">
        <div
          role="alert"
          className="mx-auto mt-16 max-w-xl rounded-card border border-punch-500/40 bg-punch-50 p-6 md:p-8"
        >
          <Heading level={1} size="heading">{calcError.heading}</Heading>
          <p className="mt-2 text-body leading-relaxed text-ink-soft">{calcError.message}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button onClick={onRetryResults}>Try again</Button>
            <Button variant="secondary" onClick={onBackToQuiz}>
              Back to the quiz
            </Button>
          </div>
        </div>
      </Shell>
    );
  }
  return (
    <Shell width="reading" className="pb-0">
      {/* The results view's one h1; screen-reader only because the sticky band is the visible top. */}
      <h1 className="sr-only">Your theological alignment results</h1>

      <div className="editorial-band sticky top-14 z-20 -mx-5 px-5 md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
        <div className="flex items-center justify-between gap-4 py-4">
          <div className="min-w-0 flex-1">
            <div className="meta text-ink-soft">Your closest match</div>
            <div className="flex items-baseline gap-2">
              <span
                className="font-display line-clamp-2 break-words text-heading font-semibold leading-snug text-ink sm:line-clamp-1 sm:truncate"
                title={selection?.name ?? undefined}
              >
                {selection?.name ?? "No matches yet"}
              </span>
              {selection && (
                <span className="num shrink-0 text-control text-accent-deep">
                  {formatMatchScore(selection.score)}%
                </span>
              )}
            </div>
          </div>
          <Button
            size="sm"
            icon={Download}
            onClick={download.run}
            disabled={download.busy}
            aria-label={download.label}
            title={download.label}
            className="min-h-[44px] min-w-[44px] shrink-0 px-0 sm:px-3"
          >
            <span className="hidden sm:inline">
              {download.busy ? "Generating…" : download.label}
            </span>
          </Button>
        </div>
        <SegmentedTabs
          tabs={RESULTS_TABS}
          active={tab}
          onChange={(id) => selectTab(id as ResultsTabId)}
        />
        {exportError && (
          <p
            role="alert"
            className="mb-2 mt-2 rounded-card border border-punch-500/40 bg-punch-50 px-3 py-2 text-control text-ink"
          >
            {exportError}
          </p>
        )}
      </div>

      <DashboardFilters
        tab={tab}
        selectedMode={selectedMode}
        activeOnly={activeOnly}
        showSpecific={showSpecific}
        onSetActiveOnly={onSetActiveOnly}
        onSetShowSpecific={onSetShowSpecific}
      />

      <div
        role="tabpanel"
        id={`results-panel-${tab}`}
        aria-labelledby={`results-tab-${tab}`}
        className="mt-5 sm:mt-8"
      >
        {tab === "matches" && (
          <>
            <MatchesPanel
              selection={selection}
              rank={1}
              userCoords={userCoordsWithDerived}
              totalListed={total}
              listLabel={listLabel}
              compareDenomId={compareDenomId}
              onStartCompare={onSetCompareDenomId}
              onOpenFingerprint={() => selectTab("fingerprint")}
              onOpenCompass={() => selectTab("compass")}
              onOpenRecord={onOpenRecord}
            />
            <RunnerUpList
              items={runnerUps}
              total={total}
              expandedKey={expandedKey}
              onToggle={(key) => setExpandedKey((current) => (current === key ? null : key))}
              showAll={showAll}
              onShowAll={() => setShowAll((value) => !value)}
              compareDenomId={compareDenomId}
              onCompare={onSetCompareDenomId}
              onOpenFingerprint={() => selectTab("fingerprint")}
              listLabel={listLabel}
              pageSize={RUNNER_UP_PAGE_SIZE}
              onOpenRecord={onOpenRecord}
            />
          </>
        )}

        {tab === "fingerprint" && (
          <FingerprintPanel
            userCoords={userCoordsWithDerived}
            expandedAxis={expandedAxis}
            onSetExpandedAxis={onSetExpandedAxis}
            compareDenomId={compareDenomId}
            onSetCompareDenomId={onSetCompareDenomId}
            allCoordinates={allCoordinates}
            activeOnly={activeOnly}
          />
        )}

        {tab === "compass" && (
          <CompassPanel
            userCoords={userCoordsWithDerived}
            userTolerance={userTolerance}
            userCertainty={userCertainty}
            activeOnly={activeOnly}
            coordinateRows={coordinateRows}
            familyMeta={familyMeta}
            xAxis={xAxis}
            yAxis={yAxis}
            onSetXAxis={onSetXAxis}
            onSetYAxis={onSetYAxis}
          />
        )}

        {tab === "labels" && <LabelsPanel userLabels={userLabels} />}

        {tab === "share" && (
          <SharePanel
            isExporting={isExporting}
            isExportingLabels={isExportingLabels}
            isExportingFingerprint={isExportingFingerprint}
            onDownloadImage={onDownloadImage}
            onDownloadLabels={onDownloadLabels}
            onDownloadFingerprint={onDownloadFingerprint}
            onRetake={onRetake}
            onReviewAnswers={onReviewAnswers}
            canReviewAnswers={canReviewAnswers}
            isReviewing={isReviewing}
            reviewError={reviewError}
          />
        )}
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule pt-4">
        <span className="meta">
          {compareName ? `Comparing against ${compareName}` : `${total} ${listLabel} ranked`}
        </span>
        <span className="meta">{uniqueLabelCount} beliefs in your profile</span>
      </div>
    </Shell>
  );
}
