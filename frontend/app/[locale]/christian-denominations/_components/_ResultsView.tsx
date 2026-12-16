"use client";

import { useMemo, type RefObject } from "react";
import type { DenominationMatch } from "../_types";
import type { Label } from "../TheologicalLabelCloud";
import type { QuizMode } from "../_storage";
import {
  filterDenomsByActive,
  filterFamiliesByActive,
  type CoordsMap,
  type RankedFamily,
} from "../_helpers";
import type { CoordinateRow } from "../../../../lib/api-types";
import type { FamilyMetaMap } from "../../../../lib/compass-data";
import { SiteFooter } from "../../_components/_SiteFooter";
import { FoundingMembers } from "../../_components/_FoundingMembers";
import { ResultsDashboard } from "./_ResultsDashboard";
import { PostQuizFeedback, type FeedbackTopMatch } from "./_PostQuizFeedback";
import ExportCard from "./_ExportCard";
import ExportLabelsCard from "./_ExportLabelsCard";
import ExportFingerprintCard from "./_ExportFingerprintCard";

export interface ResultsViewProps {
  results: DenominationMatch[];
  familyMatches: RankedFamily[];
  userCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
  selectedMode: QuizMode | null;
  questionCount: number;
  isCalculating: boolean;
  calcError: { heading: string; message: string } | null;
  showSpecific: boolean;
  compareDenomId: string | null;
  expandedAxis: string | null;
  activeOnly: boolean;
  xAxis: string;
  yAxis: string;
  allCoordinates: CoordsMap;
  coordinateRows: CoordinateRow[] | null;
  familyMeta: FamilyMetaMap;
  isExporting: boolean;
  isExportingLabels: boolean;
  isExportingFingerprint: boolean;
  /** Why the last report download failed; cleared when the next attempt starts. */
  exportError: string | null;
  onRetryResults: () => void;
  onBackToQuiz: () => void;
  /** Results only: go back to the quiz keeping every answer (Share tab). */
  onReviewAnswers: () => void;
  /** Share tab: whether there are answers on hand to review. */
  canReviewAnswers: boolean;
  /** Share tab: the question set for "Review answers" is still loading. */
  isReviewing: boolean;
  /** Share tab: why the question set for "Review answers" could not be loaded. */
  reviewError: string | null;
  onSetShowSpecific: (value: boolean) => void;
  onSetActiveOnly: (value: boolean) => void;
  onSetCompareDenomId: (value: string | null) => void;
  onSetExpandedAxis: (value: string | null) => void;
  onSetXAxis: (value: string) => void;
  onSetYAxis: (value: string) => void;
  onDownloadImage: () => void | Promise<unknown>;
  onDownloadLabels: () => void;
  onDownloadFingerprint: () => void;
  onOpenRecord: (href: string, label: string) => void;
  onRetake: () => void;
  exportRef: RefObject<HTMLDivElement | null>;
  exportLabelsRef: RefObject<HTMLDivElement | null>;
  exportFingerprintRef: RefObject<HTMLDivElement | null>;
}

/** Results, feedback, the hidden export cards and the footer. Pure presentation. */
export function ResultsView({
  results,
  familyMatches,
  userCoords,
  userTolerance,
  userCertainty,
  userLabels,
  selectedMode,
  questionCount,
  isCalculating,
  calcError,
  showSpecific,
  compareDenomId,
  expandedAxis,
  activeOnly,
  xAxis,
  yAxis,
  allCoordinates,
  coordinateRows,
  familyMeta,
  isExporting,
  isExportingLabels,
  isExportingFingerprint,
  exportError,
  onRetryResults,
  onBackToQuiz,
  onReviewAnswers,
  canReviewAnswers,
  isReviewing,
  reviewError,
  onSetShowSpecific,
  onSetActiveOnly,
  onSetCompareDenomId,
  onSetExpandedAxis,
  onSetXAxis,
  onSetYAxis,
  onDownloadImage,
  onDownloadLabels,
  onDownloadFingerprint,
  onOpenRecord,
  onRetake,
  exportRef,
  exportLabelsRef,
  exportFingerprintRef,
}: ResultsViewProps) {
  const feedbackEnabled = results.length > 0 && !isCalculating && !calcError;

  /**
   * The lists the feedback card picks positions from.
   *
   * Filtered exactly as the dashboard's own list is, because the card promises
   * the numbers in them are the numbers on the page: with "active only" on, a
   * hidden tradition must not keep a rank. Both numbers come off these two lists
   * -- the church's index in `feedbackResults`, and its `family` looked up in
   * `feedbackFamilies` -- so the derived family place moves with the dashboard
   * rather than with a list the reader cannot see.
   */
  const feedbackFamilies = useMemo(
    () => (activeOnly ? filterFamiliesByActive(familyMatches, allCoordinates) : familyMatches),
    [activeOnly, familyMatches, allCoordinates]
  );
  const feedbackResults = useMemo(
    () => (activeOnly ? filterDenomsByActive(results, allCoordinates) : results),
    [activeOnly, results, allCoordinates]
  );

  /**
   * Same lists, same Traditions/Families choice as the dashboard: #1 here is
   * #1 there. The feedback prompt names this entry and says which kind it is,
   * so "active only" and "rank by families" cannot leave it asking about a
   * different, unfiltered tradition.
   */
  const displayFamilies =
    selectedMode === "quick" && !showSpecific && feedbackFamilies.length > 0;
  const feedbackTopMatch: FeedbackTopMatch | null = displayFamilies
    ? { kind: "family", id: null, name: feedbackFamilies[0].family }
    : feedbackResults[0]
      ? { kind: "denomination", id: feedbackResults[0].id, name: feedbackResults[0].name }
      : null;


  return (
    <>
        {/* HIDDEN EXPORT CARDS */}
        <ExportCard
          ref={exportRef}
          results={results}
          familyMatches={familyMatches}
          userCoords={userCoords}
          userTolerance={userTolerance}
          userCertainty={userCertainty}
          selectedMode={selectedMode}
          showSpecific={showSpecific}
          displayFamilies={displayFamilies}
          activeOnly={activeOnly}
          allCoordinates={allCoordinates}
          coordinateRows={coordinateRows}
          familyMeta={familyMeta}
          timestamp={new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
          questionCount={questionCount}
          xAxis={xAxis}
          yAxis={yAxis}
        />

        <ExportLabelsCard
          userLabels={userLabels}
          selectedMode={selectedMode}
          questionCount={questionCount}
          onRef={(el: HTMLDivElement | null) => { exportLabelsRef.current = el; }}
        />

        <ExportFingerprintCard
          userCoords={userCoords}
          userTolerance={userTolerance}
          userCertainty={userCertainty}
          selectedMode={selectedMode}
          questionCount={questionCount}
          onRef={(el: HTMLDivElement | null) => { exportFingerprintRef.current = el; }}
        />
        <ResultsDashboard
          results={results}
          familyMatches={familyMatches}
          userCoords={userCoords}
          userTolerance={userTolerance}
          userCertainty={userCertainty}
          userLabels={userLabels}
          selectedMode={selectedMode}
          isCalculating={isCalculating}
          calcError={calcError}
          onRetryResults={onRetryResults}
          onBackToQuiz={onBackToQuiz}
          onReviewAnswers={onReviewAnswers}
          canReviewAnswers={canReviewAnswers}
          isReviewing={isReviewing}
          reviewError={reviewError}
          showSpecific={showSpecific}
          compareDenomId={compareDenomId}
          expandedAxis={expandedAxis}
          allCoordinates={allCoordinates}
          coordinateRows={coordinateRows}
          familyMeta={familyMeta}
          isExporting={isExporting}
          isExportingLabels={isExportingLabels}
          isExportingFingerprint={isExportingFingerprint}
          exportError={exportError}
          activeOnly={activeOnly}
          onSetActiveOnly={onSetActiveOnly}
          onSetShowSpecific={onSetShowSpecific}
          onSetCompareDenomId={onSetCompareDenomId}
          onSetExpandedAxis={onSetExpandedAxis}
          xAxis={xAxis}
          yAxis={yAxis}
          onSetXAxis={onSetXAxis}
          onSetYAxis={onSetYAxis}
          onDownloadImage={onDownloadImage}
          onDownloadLabels={onDownloadLabels}
          onDownloadFingerprint={onDownloadFingerprint}
          onOpenRecord={onOpenRecord}
          onRetake={onRetake}
        />

        {/* Task 0.9: the feedback card sits below the dashboard, outside its
            <main>, so the page keeps exactly one main landmark. Dev/mod "skip
            to a result" runs show it too -- a moderator needs the form itself
            to check the UI -- and only a view still calculating, one whose
            calculation failed, or one with no match to judge hides it: there
            is nothing to rate. */}
        {feedbackEnabled && <FoundingMembers variant="results" />}

        <PostQuizFeedback
          mode={selectedMode ?? "quick"}
          familyMatches={feedbackFamilies}
          results={feedbackResults}
          topMatch={feedbackTopMatch}
          answeredCount={questionCount}
          enabled={feedbackEnabled}
        />

        {/* GLOBAL FOOTER - the same component the landing page renders, so the
            verse, the link row and the project line are one definition. The
            links stay in-tab (`Link`, not an absolute URL) so the leave dialog
            still owns the exit from a result. */}
        <SiteFooter />
    </>
  );
}
