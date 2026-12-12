"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "../../_components/_Button";
import { Dialog } from "../../_components/_Dialog";
import { Heading } from "../../_components/_Heading";
import { Shell } from "./_Shell";
import { SegmentedTabs } from "./_SegmentedTabs";
import { MatchesPanel } from "./_sections/MatchesPanel";
import { RunnerUpList } from "./_sections/RunnerUpList";
import { FingerprintPanel } from "./_sections/FingerprintPanel";
import { CompassPanel } from "./_sections/CompassPanel";
import { LabelsPanel } from "./_sections/LabelsPanel";
import { SharePanel } from "./_sections/SharePanel";
import { FiltersHelpButton } from "./_FiltersHelp";
import { uniqueLabels, type Label } from "../TheologicalLabelCloud";
import {
  ResultSelection,
  ResultsTabId,
  RunnerUpItem,
} from "./_sections/_panelTypes";
import { filterFamiliesByActive, formatMembers } from "../_helpers";

/**
 * How many runner-ups show before "Show all N".
 *
 * Nine, not ten: the top match is a separate card above this list, so nine
 * here makes the default view read as "your top ten" - the number people
 * expect - instead of an unexplained eleven.
 */
const PAGE_SIZE = 9;

export interface ResultsDashboardProps {
  results: any[];
  familyMatches: any[];
  userCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
  selectedMode: "quick" | "standard" | "deep" | null;
  isCalculating: boolean;
  /**
   * Set when the calculation failed and there is nothing to show. Rendered in
   * place of the dashboard, so an outage reads as an explanation instead of as
   * "no matches". Ignored when `results` already holds a good result: a failed
   * re-calculation from the dev tools must not wipe a result the reader can
   * still read.
   */
  calcError: { heading: string; message: string } | null;
  onRetryResults: () => void;
  onBackToQuiz: () => void;
  showSpecific: boolean;
  activeOnly: boolean;
  compareDenomId: string | null;
  expandedAxis: string | null;
  allCoordinates: Map<string, { name: string; family: string; dimCoords: Record<string, number>; isActive?: boolean; estMembers?: number | null }>;
  isExporting: boolean;
  isExportingLabels: boolean;
  isExportingFingerprint: boolean;
  onSetShowSpecific: (val: boolean) => void;
  onSetActiveOnly: (val: boolean) => void;
  onSetCompareDenomId: (id: string | null) => void;
  onSetExpandedAxis: (axis: string | null) => void;
  /**
   * The compass axes. Held here rather than inside the chart so the hidden
   * export card can draw the same pair -- and so the choice survives a tab
   * switch, which unmounts the chart.
   */
  xAxis: string;
  yAxis: string;
  onSetXAxis: (key: string) => void;
  onSetYAxis: (key: string) => void;
  /** Resolves `false` when the image could not be produced, so the dialog can keep itself open. */
  onDownloadImage: () => void | Promise<unknown>;
  onDownloadLabels: () => void;
  onDownloadFingerprint: () => void;
  onRetake: () => void;
}

/** A small segmented control used for the results filters. */
function Toggle<T extends string | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="meta hidden sm:inline">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex overflow-hidden rounded-card border border-rule-strong"
      >
        {options.map((option) => {
          const isActive = value === option.value;
          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(option.value)}
              className={`px-2.5 py-1 text-control font-medium transition-colors ${
                isActive
                  ? "bg-accent text-white"
                  : "text-ink-muted hover:bg-muted-soft hover:text-ink"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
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
  showSpecific,
  activeOnly,
  compareDenomId,
  expandedAxis,
  allCoordinates,
  isExporting,
  isExportingLabels,
  isExportingFingerprint,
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
  onRetake,
}: ResultsDashboardProps) {
  const router = useRouter();
  const [tab, setTab] = useState<ResultsTabId>("matches");
  const [showAll, setShowAll] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  /**
   * Leaving the results for a tradition's full record is the one exit that can
   * lose the downloaded copy: the results live in this tab's storage, and a
   * reader who clears site data on the next device has nothing. So the first
   * exit in a tab session asks whether to keep a PNG first; after that the same
   * reader has already answered and is not interrupted again.
   */
  const [pendingRecord, setPendingRecord] = useState<{ href: string; label: string } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadBusy, setDownloadBusy] = useState(false);

  const ACK_KEY = "theocompass_results_exit_ack";

  function acknowledgeExit() {
    try {
      window.sessionStorage.setItem(ACK_KEY, "1");
    } catch {
      /* private mode: the prompt will simply appear again next time */
    }
  }

  function openRecord(href: string, label: string) {
    let acknowledged = false;
    try {
      acknowledged = window.sessionStorage.getItem(ACK_KEY) === "1";
    } catch {
      acknowledged = false;
    }
    if (acknowledged) {
      router.push(href);
      return;
    }
    setDownloadError(null);
    setPendingRecord({ href, label });
  }

  async function downloadAndContinue() {
    if (!pendingRecord) return;
    setDownloadBusy(true);
    setDownloadError(null);
    try {
      const result = await onDownloadImage();
      if (result === false) {
        setDownloadError("The image could not be generated. You can still continue without it.");
        return;
      }
      acknowledgeExit();
      setPendingRecord(null);
      router.push(pendingRecord.href);
    } catch {
      setDownloadError("The image could not be generated. You can still continue without it.");
    } finally {
      setDownloadBusy(false);
    }
  }

  function continueWithoutDownload() {
    if (!pendingRecord) return;
    acknowledgeExit();
    const href = pendingRecord.href;
    setPendingRecord(null);
    router.push(href);
  }

  // Tolerance and certainty are separate meta-axes computed server-side.
  const userCoordsWithDerived: Record<string, number> = {
    ...userCoords,
    tolerance: userTolerance,
    certainty: userCertainty,
  };

  // Same dedupe the label cloud applies. A multi-select answer can contribute
  // three raw entries but only two chips, because two options in the data can
  // carry the same label text, and this count has to agree with the list it is
  // counting rather than with the payload's length.
  const uniqueLabelCount = useMemo(() => uniqueLabels(userLabels).length, [userLabels]);

  const familyMatchesFiltered = useMemo(
    () => (activeOnly ? filterFamiliesByActive(familyMatches, allCoordinates) : familyMatches),
    [activeOnly, familyMatches, allCoordinates]
  );

  const displayFamilies =
    selectedMode === "quick" && !showSpecific && familyMatchesFiltered.length > 0;

  const listResults = useMemo(() => {
    const enriched = results.map((d: any) => {
      const coord = allCoordinates.get(d.id);
      return {
        ...d,
        isActive: d.isActive ?? coord?.isActive,
        estMembers: d.estMembers ?? coord?.estMembers,
      };
    });
    return activeOnly ? enriched.filter((d: any) => d.isActive !== false) : enriched;
  }, [results, allCoordinates, activeOnly]);

  const total = displayFamilies ? familyMatchesFiltered.length : listResults.length;
  const listLabel = displayFamilies ? "families" : "traditions";

  /** The #1 result, normalised into one shape for either mode. */
  const selection: ResultSelection | null = useMemo(() => {
    if (displayFamilies) {
      const fam = familyMatchesFiltered[0];
      if (!fam) return null;
      return {
        key: fam.family,
        kind: "family",
        name: fam.family,
        score: fam.matchPercentage ?? 0,
        description: fam.description || "No description available for this family.",
        founded: fam.founded || undefined,
        origin: fam.origin || undefined,
        members: fam.members || undefined,
        closestDenom: fam.topDenomination
          ? {
              name: fam.topDenomination.name,
              matchPercentage: fam.topDenomination.matchPercentage ?? 0,
            }
          : null,
        membersInFamily: (fam.allDenominations ?? []).map((denom: any) => ({
          name: denom.name,
          matchPercentage: denom.matchPercentage ?? 0,
        })),
      };
    }

    const denom = listResults[0];
    if (!denom) return null;
    return {
      key: denom.id,
      kind: "denomination",
      name: denom.name,
      score: denom.matchPercentage ?? 0,
      description: denom.description || "No description available for this tradition.",
      family: denom.family,
      founded: denom.foundedyear || undefined,
      origin: denom.regionorigin || undefined,
      members: denom.estMembers ? `~${formatMembers(denom.estMembers)} members` : undefined,
      isActive: denom.isActive,
      dimCoords: denom.dimCoords,
    };
  }, [displayFamilies, familyMatchesFiltered, listResults]);

  /** Ranks 2..N, trimmed to PAGE_SIZE unless expanded. */
  const runnerUps: RunnerUpItem[] = useMemo(() => {
    if (displayFamilies) {
      const rest = familyMatchesFiltered.slice(1);
      const shown = showAll ? rest : rest.slice(0, PAGE_SIZE);
      return shown.map((fam: any, index: number) => ({
        key: fam.family,
        kind: "family",
        family: fam.family,
        rank: index + 2,
        name: fam.family,
        sublabel: fam.topDenomination?.name
          ? `Closest: ${fam.topDenomination.name}`
          : undefined,
        score: fam.matchPercentage ?? 0,
        description: fam.description,
        founded: fam.founded || undefined,
        origin: fam.origin || undefined,
        members: fam.members || undefined,
      }));
    }

    const rest = listResults.slice(1);
    const shown = showAll ? rest : rest.slice(0, PAGE_SIZE);
    return shown.map((denom: any, index: number) => ({
      key: denom.id,
      kind: "denomination",
      family: denom.family,
      rank: index + 2,
      name: denom.name,
      sublabel: denom.family,
      score: denom.matchPercentage ?? 0,
      description: denom.description,
      founded: denom.foundedyear || undefined,
      origin: denom.regionorigin || undefined,
      members: denom.estMembers ? `~${formatMembers(denom.estMembers)} members` : undefined,
      isActive: denom.isActive,
      dimCoords: denom.dimCoords,
    }));
  }, [displayFamilies, familyMatchesFiltered, listResults, showAll]);

  const compareName =
    compareDenomId !== null ? allCoordinates.get(compareDenomId)?.name : undefined;

  /**
   * The download button follows the active tab. It used to be hard-wired to the
   * match-summary PNG, so "Download" on the Labels tab handed you a compass.
   * Compass has no dedicated export card yet, so it falls back to the summary.
   */
  const download = {
    matches: { label: "Download matches", run: onDownloadImage, busy: isExporting },
    fingerprint: { label: "Download fingerprint", run: onDownloadFingerprint, busy: isExportingFingerprint },
    compass: { label: "Download summary", run: onDownloadImage, busy: isExporting },
    labels: { label: "Download labels", run: onDownloadLabels, busy: isExportingLabels },
    share: { label: "Download summary", run: onDownloadImage, busy: isExporting },
  }[tab];


  const tabs = [
    { id: "matches", label: "Matches" },
    { id: "fingerprint", label: "Fingerprint" },
    { id: "compass", label: "Compass" },
    { id: "labels", label: "Labels" },
    { id: "share", label: "Share" },
  ];

  if (isCalculating) {
    return (
      <Shell width="reading">
        <div
          className="flex flex-col items-center justify-center gap-4 py-24"
          aria-live="polite"
        >
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-rule border-t-accent" />
          <p className="text-body text-ink-soft">Calculating alignment…</p>
        </div>
      </Shell>
    );
  }

  if (calcError && results.length === 0) {
    return (
      <Shell width="reading">
        <div
          role="alert"
          className="mx-auto mt-16 max-w-xl rounded-card border border-punch-500/40 bg-punch-50 p-6"
        >
          <Heading level={1} size="heading">{calcError.heading}</Heading>
          <p className="mt-2 text-body leading-relaxed text-ink-soft">{calcError.message}</p>
          {/* Two ways out: retry in place (the answers are still in state), or
              step back into the quiz to change them. Neither can lose work. */}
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
    <Shell width="reading" className="pb-24">
      {/* The results view's own title, once. Every panel below starts at h2 and
          the sticky bar's "Your closest match" is a status line, not a page
          title - so without this the document outline began at h2 and the only
          h1 in the DOM belonged to an off-screen download card. Screen-reader
          only on purpose: the sticky band is the visible top of the page and a
          28px title above it would push the tabs below the fold. */}
      <h1 className="sr-only">Your theological alignment results</h1>

      {/* ── Sticky: where you are + how to move ───────────────────────── */}
      <div className="chrome-band sticky top-14 z-20 -mx-5 px-5 md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="meta">Your closest match</div>
            <div className="flex items-baseline gap-2">
              {/* Two lines on a phone: a 34-character tradition name used to be
                  cut to "Independent/Liberal Cat…" next to the download button. */}
              <span
                className="line-clamp-2 break-words text-control font-semibold leading-snug text-ink sm:line-clamp-1 sm:truncate"
                title={selection?.name ?? undefined}
              >
                {selection?.name ?? "No matches yet"}
              </span>
              {selection && (
                <span className="num shrink-0 text-control text-accent">
                  {selection.score}%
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
            className="shrink-0"
          >
            <span className="hidden sm:inline">
              {download.busy ? "Generating…" : download.label}
            </span>
          </Button>
        </div>
        <SegmentedTabs
          tabs={tabs}
          active={tab}
          onChange={(id) => setTab(id as ResultsTabId)}
        />
      </div>

      {/* ── Filters: one short row instead of ~450px of chrome ────────── */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule py-2">
        <Toggle
          label="Status"
          value={activeOnly}
          onChange={onSetActiveOnly}
          options={[
            { value: false, label: "All traditions" },
            { value: true, label: "Active only" },
          ]}
        />
        {selectedMode === "quick" && (
          <Toggle
            label="Rank by"
            value={showSpecific}
            onChange={onSetShowSpecific}
            options={[
              { value: true, label: "Traditions" },
              { value: false, label: "Families" },
            ]}
          />
        )}
        <FiltersHelpButton quickMode={selectedMode === "quick"} />
      </div>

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
              onOpenFingerprint={() => setTab("fingerprint")}
              onOpenCompass={() => setTab("compass")}
              onOpenRecord={openRecord}
            />

            <RunnerUpList
              items={runnerUps}
              total={total}
              expandedKey={expandedKey}
              onToggle={(key) =>
                setExpandedKey((current) => (current === key ? null : key))
              }
              showAll={showAll}
              onShowAll={() => setShowAll((value) => !value)}
              compareDenomId={compareDenomId}
              onCompare={onSetCompareDenomId}
              onOpenFingerprint={() => setTab("fingerprint")}
              listLabel={listLabel}
              pageSize={PAGE_SIZE}
              onOpenRecord={openRecord}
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
          />
        )}
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule pt-4">
        <span className="meta">
          {compareName ? `Comparing against ${compareName}` : `${total} ${listLabel} ranked`}
        </span>
        <span className="meta">{uniqueLabelCount} beliefs in your profile</span>
      </div>

      <Dialog
        open={pendingRecord !== null}
        onClose={() => setPendingRecord(null)}
        eyebrow="Before you go"
        title="Keep a copy of your results?"
        footer={
          <>
            <Button onClick={downloadAndContinue} loading={downloadBusy}>
              Download and continue
            </Button>
            <Button variant="secondary" onClick={continueWithoutDownload} disabled={downloadBusy}>
              Continue without downloading
            </Button>
            <Button
              variant="ghost"
              onClick={() => setPendingRecord(null)}
              disabled={downloadBusy}
            >
              Stay here
            </Button>
          </>
        }
      >
        <p>
          Your results are saved in this browser. A download keeps them if you clear site data
          or switch devices.
        </p>
        {pendingRecord && (
          <p className="meta mt-3">
            Opening {pendingRecord.label}
          </p>
        )}
        {downloadError && (
          <p className="mt-3 text-control text-punch-ink" role="alert">
            {downloadError}
          </p>
        )}
      </Dialog>
    </Shell>
  );
}

