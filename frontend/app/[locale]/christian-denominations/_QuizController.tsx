"use client";
import { useCallback, useMemo, useReducer, useRef, useState } from "react";
import { DEFAULT_X_AXIS, DEFAULT_Y_AXIS } from "./CompassChart";
import { isQuizMode } from "./_storage";
import { initialQuizState, quizReducer } from "./_quiz-state";
import { shuffleAnswers } from "./_quiz-controller-helpers";
import { useQuizPersistence } from "./_useQuizPersistence";
import {
  useQuizDocumentTitle,
  useQuizLandscape,
  useQuizMounted,
  useQuizScrollToTop,
} from "./_useQuizCompass";
import { useQuizReview } from "./_useQuizReview";
import { useQuizExport } from "./_useQuizExport";
import { useQuizLeave } from "./_useQuizLeave";
import { useQuizFlow } from "./_useQuizFlow";
import { useQuizDevTools } from "./_useQuizDevTools";
import { useQuizShortcuts } from "./_useQuizShortcuts";
import { PageHeader } from "./_components/_PageHeader";
import { Modals } from "./_components/_Modals";
import { ModeSelectView } from "./_components/_ModeSelectView";
import { InstructionsView } from "./_components/_InstructionsView";
import { ResultsView } from "./_components/_ResultsView";
import { QuizView } from "./_components/_QuizView";
import { ReviewView } from "./_components/_ReviewView";
export default function QuizController() {
  const [quiz, dispatch] = useReducer(quizReducer, null, initialQuizState);
  const {
    view: currentView,
    mode: selectedMode,
    questions,
    currentQuestionIndex,
    answers: userAnswers,
    draft,
    results: quizResults,
    answeredCount: answeredQuestionCount,
  } = quiz;
  const {
    selectedAnswers,
    expandedInfo,
    isSilenceSelected,
    silenceType,
    silenceSource,
    multiSelectEnabled,
    certainty,
    tolerance,
  } = draft;
  const {
    matches: matchResults,
    familyMatches,
    userCoords,
    userTolerance,
    userCertainty,
    userLabels,
  } = quizResults;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSpecific, setShowSpecific] = useState(true);
  const [activeOnly, setActiveOnly] = useState(false);
  const [xAxis, setXAxis] = useState(DEFAULT_X_AXIS);
  const [yAxis, setYAxis] = useState(DEFAULT_Y_AXIS);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcError, setCalcError] = useState<{ heading: string; message: string } | null>(null);
  const [compareDenomId, setCompareDenomId] = useState<string | null>(null);
  const [expandedAxis, setExpandedAxis] = useState<string | null>(null);
  const [showDevModal, setShowDevModal] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [showSaveToast, setShowSaveToast] = useState(false);
  const triggerSaveToast = useCallback(() => {
    setShowSaveToast(true);
    setTimeout(() => setShowSaveToast(false), 1600);
  }, []);
  useQuizPersistence(quiz, dispatch, triggerSaveToast);
  const skipResultsSaveRef = useRef(false);
  const completionSourceRef = useRef<"quiz" | "dev">("quiz");
  const [showMultiSelectModal, setShowMultiSelectModal] = useState(false);
  const [showCategoryTransition, setShowCategoryTransition] = useState(false);
  const [transitionCategoryName, setTransitionCategoryName] = useState("");
  const totalQuestions = questions.length;
  const currentQuestion = questions[currentQuestionIndex];
  useQuizDocumentTitle(currentView, currentQuestionIndex, totalQuestions);
  const { coordinateRows, familyMeta, allCoordinates, results } = useQuizLandscape(
    currentView,
    matchResults
  );
  const isMounted = useQuizMounted();
  const {
    isReviewLoading,
    reviewError,
    clearReviewParam,
    handleReviewAnswers,
    handleExitReview,
    handleBackToQuizFromError,
  } = useQuizReview(quiz, dispatch);
  const {
    exportRef,
    exportLabelsRef,
    exportFingerprintRef,
    isExporting,
    isExportingLabels,
    isExportingFingerprint,
    exportError,
    setExportError,
    handleDownloadFingerprint,
    handleDownloadImage,
    handleDownloadLabels,
  } = useQuizExport(results, selectedMode, userLabels);
  const {
    showBackModal,
    saveResultsError,
    requestLeaveResults,
    closeBackModal,
    handleConfirmBack,
    handleLeaveKeepingResults,
    handleSaveResultsAndLeave,
    handleLeaveDeletingResults,
    guardResultsLink,
  } = useQuizLeave(quiz, dispatch, skipResultsSaveRef);
  const {
    handleConfirmRestart,
    startInstructions,
    startQuiz,
    handleToggleAnswer,
    handleEnableMultiSelect,
    handleDisableMultiSelect,
    handleSilenceClick,
    handleNoneOfTheAbove,
    toggleInfo,
    handleNext,
    runCalculation,
    handleBack,
  } = useQuizFlow({
    quiz,
    dispatch,
    isLoading,
    error,
    skipResultsSaveRef,
    completionSourceRef,
    setIsLoading,
    setError,
    setIsCalculating,
    setCalcError,
    setExportError,
    setShowMultiSelectModal,
    setShowCategoryTransition,
    setShowRestartModal,
    setTransitionCategoryName,
    setShowSpecific,
    setActiveOnly,
    clearReviewParam,
  });
  const { handleDevAutoFill, handleDevDenomFill } = useQuizDevTools({
    quiz,
    dispatch,
    devCode,
    completionSourceRef,
    setIsCalculating,
    setCalcError,
    setShowDevModal,
  });
  const handleConfirmDev = () => {
    void handleDevAutoFill();
    setShowDevModal(false);
  };
  useQuizScrollToTop(currentView, currentQuestionIndex);
  const shuffledAnswers = useMemo(
    () => (currentQuestion?.answers ? shuffleAnswers(currentQuestion.answers) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reshuffle only per question id
    [currentQuestion?.id]
  );
  const displayAnswers =
    isMounted && currentQuestion ? shuffledAnswers : currentQuestion?.answers || [];
  useQuizShortcuts({
    currentView,
    displayAnswers,
    draft,
    onToggleAnswer: handleToggleAnswer,
    onNext: handleNext,
    onNoneOfTheAbove: handleNoneOfTheAbove,
  });
  const modals = (
    <Modals
      showBackModal={showBackModal}
      showDevModal={showDevModal}
      showRestartModal={showRestartModal}
      showMultiSelectModal={showMultiSelectModal}
      onCloseMultiSelectModal={() => setShowMultiSelectModal(false)}
      onConfirmMultiSelect={handleEnableMultiSelect}
      devCode={devCode}
      onUnlockDevTools={() => {
        setShowRestartModal(false);
        setShowDevModal(true);
      }}
      onCloseBackModal={closeBackModal}
      onCloseDevModal={() => setShowDevModal(false)}
      onCloseRestartModal={() => {
        setShowRestartModal(false);
        setDevCode("");
      }}
      onConfirmBack={handleConfirmBack}
      onConfirmDev={handleConfirmDev}
      onConfirmRestart={handleConfirmRestart}
      onDevDenomFill={handleDevDenomFill}
      onSetDevCode={setDevCode}
      backContext={currentView === "results" && results.length > 0 ? "results" : "progress"}
      resultsSaved={quiz.resultsSaved}
      onLeaveKeepingResults={handleLeaveKeepingResults}
      onSaveResultsAndLeave={handleSaveResultsAndLeave}
      onLeaveDeletingResults={handleLeaveDeletingResults}
      saveResultsError={saveResultsError}
    />
  );
  const savedMode = questions.length > 0 && isQuizMode(selectedMode) ? selectedMode : null;
  const questionCount = answeredQuestionCount || questions.length;
  const showRestart = currentView === "results" || currentView === "quiz";
  if (currentView === "quiz" && !currentQuestion) {
    return <div className="p-10 text-center">Error: No question data found.</div>;
  }
  return (
    <div
      className={`min-h-screen bg-paper flex flex-col font-sans text-ink${
        currentView === "results" ? " relative overflow-x-hidden" : ""
      }`}
      onClickCapture={currentView === "results" ? guardResultsLink : undefined}
    >
      <PageHeader
        showRestart={showRestart}
        onLogoClick={() => requestLeaveResults("/")}
        onBackClick={currentView === "review" ? handleExitReview : () => requestLeaveResults("/")}
        backLabel={currentView === "review" ? "Back to results" : "Main page"}
        backAriaLabel={currentView === "review" ? "Back to results" : "Back to main page"}
        onRestartClick={() => setShowRestartModal(true)}
      />

      {currentView === "mode-select" && (
        <ModeSelectView savedMode={savedMode} onSelectQuick={() => startInstructions("quick")} />
      )}

      {currentView === "instructions" && (
        <InstructionsView
          isLoading={isLoading}
          error={error}
          canStart={!isLoading && !error && questions.length > 0}
          onStartQuiz={startQuiz}
          onRetry={() => startInstructions(selectedMode!)}
        />
      )}

      {currentView === "results" && (
        <ResultsView
          results={results}
          familyMatches={familyMatches}
          userCoords={userCoords}
          userTolerance={userTolerance}
          userCertainty={userCertainty}
          userLabels={userLabels}
          selectedMode={selectedMode}
          questionCount={questionCount}
          isCalculating={isCalculating}
          calcError={calcError}
          showSpecific={showSpecific}
          compareDenomId={compareDenomId}
          expandedAxis={expandedAxis}
          activeOnly={activeOnly}
          xAxis={xAxis}
          yAxis={yAxis}
          allCoordinates={allCoordinates}
          coordinateRows={coordinateRows}
          familyMeta={familyMeta}
          isExporting={isExporting}
          isExportingLabels={isExportingLabels}
          isExportingFingerprint={isExportingFingerprint}
          exportError={exportError}
          onRetryResults={() => void runCalculation(userAnswers)}
          onBackToQuiz={handleBackToQuizFromError}
          onReviewAnswers={() => void handleReviewAnswers()}
          canReviewAnswers={Object.keys(quiz.answers).length > 0}
          isReviewing={isReviewLoading}
          reviewError={reviewError}
          onSetShowSpecific={setShowSpecific}
          onSetActiveOnly={setActiveOnly}
          onSetCompareDenomId={setCompareDenomId}
          onSetExpandedAxis={setExpandedAxis}
          onSetXAxis={setXAxis}
          onSetYAxis={setYAxis}
          onDownloadImage={handleDownloadImage}
          onDownloadLabels={handleDownloadLabels}
          onDownloadFingerprint={handleDownloadFingerprint}
          onOpenRecord={requestLeaveResults}
          onRetake={() => setShowRestartModal(true)}
          exportRef={exportRef}
          exportLabelsRef={exportLabelsRef}
          exportFingerprintRef={exportFingerprintRef}
        />
      )}

      {currentView === "quiz" && (
        <QuizView
          showSaveToast={showSaveToast}
          currentQuestion={currentQuestion}
          currentQuestionIndex={currentQuestionIndex}
          totalQuestions={totalQuestions}
          mode={selectedMode ?? "quick"}
          displayAnswers={displayAnswers}
          selectedAnswers={selectedAnswers}
          expandedInfo={expandedInfo}
          isSilenceSelected={isSilenceSelected}
          apatheticSelected={
            isSilenceSelected && silenceType !== "hostile" && silenceSource !== "answer-none"
          }
          hostileSelected={isSilenceSelected && silenceType === "hostile"}
          certainty={certainty}
          tolerance={tolerance}
          showCategoryTransition={showCategoryTransition}
          transitionCategoryName={transitionCategoryName}
          multiSelectEnabled={multiSelectEnabled}
          noneOfAboveSelected={
            isSilenceSelected && silenceType === "apathetic" && silenceSource === "answer-none"
          }
          onToggleAnswer={handleToggleAnswer}
          onToggleInfo={toggleInfo}
          onSelectApathetic={() => handleSilenceClick("apathetic")}
          onSelectHostile={() => handleSilenceClick("hostile")}
          onSelectNone={handleNoneOfTheAbove}
          onOpenMultiSelectMode={() => setShowMultiSelectModal(true)}
          onDisableMultiSelect={handleDisableMultiSelect}
          onSetCertainty={(value) => dispatch({ type: "setCertainty", value })}
          onSetTolerance={(value) => dispatch({ type: "setTolerance", value })}
          onNext={handleNext}
          onBack={handleBack}
          onDismissCategoryTransition={() => setShowCategoryTransition(false)}
        />
      )}

      {currentView === "review" && (
        <ReviewView
          questions={questions}
          answers={userAnswers}
          onBackToResults={handleExitReview}
        />
      )}

      {modals}
    </div>
  );
}
