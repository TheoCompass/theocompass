"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { DEFAULT_X_AXIS, DEFAULT_Y_AXIS } from "./CompassChart";
import { useRouter } from 'next/navigation';
import { labelText, type Label } from "./TheologicalLabelCloud";
import { trackEvent } from '../../../lib/gtag';
import {
  calculateResults,
  createQuizSessionId,
  fetchCoordinateRows,
  fetchDevProfile,
  fetchFamilyMeta,
  fetchQuestions,
  recordQuizCompletion,
} from '../../../lib/api';
import { buildCoordinateMap, buildFamilyMetaMap, type FamilyMetaMap } from '../../../lib/compass-data';
import type { CoordinateRow } from '../../../lib/api-types';
import { ApiError, isNetworkError } from '../../../lib/http';
import {
  D1_LIMIT_HEADING,
  D1_LIMIT_QUIZ_NOTE,
  d1LimitMessage,
  isD1LimitError,
} from '../../../lib/d1-limit';
import { captureExport } from '../../../lib/export-capture';
import { downloadCanvas } from '../../../lib/export-download';
import type { Question, UserResponse } from './_types';
import { AXIS_LABELS, QUIZ_CATEGORY_LABELS } from './_constants';
import {
  FINAL_RESULTS_KEY,
  QUIZ_PROGRESS_KEY,
  isQuizMode,
  removeStored,
  writeStored,
} from './_storage';
import { initialQuizState, quizReducer, recordAnswer } from './_quiz-state';
import { useQuizPersistence } from './_useQuizPersistence';
import { PageHeader } from './_components/_PageHeader';
import { isAnyDialogOpen } from '../_components/_Dialog';
import { Modals } from './_components/_Modals';
import { ModeSelectView } from './_components/_ModeSelectView';
import { InstructionsView } from './_components/_InstructionsView';
import { ResultsView } from './_components/_ResultsView';
import { QuizView } from './_components/_QuizView';
import { ReviewView } from './_components/_ReviewView';

/**
 * One plain-language line for any failed report download. The reader cannot do
 * anything with the underlying error (usually a browser refusing to encode a
 * large canvas), so the only useful next steps are trying again or taking a
 * screenshot. Every download handler sets this.
 */
const EXPORT_ERROR_MESSAGE =
  "Couldn't create the image — try again, or take a screenshot if it keeps failing.";

/**
 * The one definition of what a finished quiz looks like in localStorage.
 *
 * Normal completion and the results-leave dialog both write through here, so
 * the key and the stored shape cannot drift apart. The answers travel with
 * the result so "Review answers" still has something to show after a reload.
 */
function persistFinalResults(snapshot: {
  matches: unknown[];
  familyMatches: unknown[];
  userDimCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  userLabels: Label[];
  selectedMode: "quick" | "standard" | "deep" | null;
  answeredCount: number;
  userAnswers: Record<string, UserResponse>;
}): boolean {
  const saved = writeStored(
    FINAL_RESULTS_KEY,
    JSON.stringify({ ...snapshot, timestamp: new Date().getTime() })
  );
  if (!saved) {
    console.error("Failed to save results: browser storage is unavailable or full");
  }
  return saved;
}

/**
 * The copy for a failed calculation.
 *
 * Quota first: it is the one failure that is ours rather than the reader's, it
 * comes with a reset time worth sharing, and the quiz autosaves after every
 * answer -- so the useful message is "nothing is lost, come back at ...".
 * Anything else stays generic, because a stack trace helps nobody mid-quiz.
 */
function describeCalculationError(error: unknown): { heading: string; message: string } {
  if (isD1LimitError(error)) {
    return {
      heading: D1_LIMIT_HEADING,
      message: `${d1LimitMessage(error)} ${D1_LIMIT_QUIZ_NOTE}`,
    };
  }

  return {
    heading: "Results are not ready",
    message:
      "The calculation could not be completed. Your answers are still saved in this browser, so nothing is lost — try again, or go back to the quiz.",
  };
}

/**
 * The copy for a failed question load, which happens before the quiz starts.
 *
 * The API's own words are never shown: "SQL Error" and a status code tell the
 * reader nothing they can act on, and "check your database API" -- the advice
 * this used to give -- asked a visitor to debug our deployment. A connection
 * failure is the one case where their side is genuinely worth checking, so it
 * says so; everything else admits the failure is ours. The quota outage never
 * reaches here: it is answered with a reset time, further down.
 */
function describeQuestionsError(error: unknown): string {
  if (isNetworkError(error)) {
    return "We couldn't reach TheoCompass. Check your connection, then try again.";
  }
  return "The questions could not be loaded just now. Please try again in a moment.";
}

export default function QuizController() {
  // --- QUIZ STATE ---
  // Everything that decides what the quiz shows and remembers lives in the pure
  // reducer (`_quiz-state.ts`). This component keeps only presentation state:
  // modals, export spinners and transient request flags. The walkthrough demo's
  // own state lives in `_InstructionsView`.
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
  // Raw matches from the calculation. `results` (below, in the derived block)
  // is the enriched view every handler and panel reads.
  const {
    matches: matchResults,
    familyMatches,
    userCoords,
    userTolerance,
    userCertainty,
    userLabels,
  } = quizResults;

  // --- TRANSIENT UI STATE ---
  const [isMounted, setIsMounted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSpecific, setShowSpecific] = useState(true);
  // 0.5: global "active only" filter, shared by the results page AND the export image
  const [activeOnly, setActiveOnly] = useState(false);
  /**
   * The compass axes, shared by the results page AND the export image.
   *
   * They used to live inside CompassChart, which meant the hidden export card --
   * a second instance of that chart -- printed its own defaults (Theology x
   * Worship) whatever the reader had picked. Holding them here also keeps the
   * choice when a tab switch unmounts the chart.
   */
  const [xAxis, setXAxis] = useState(DEFAULT_X_AXIS);
  const [yAxis, setYAxis] = useState(DEFAULT_Y_AXIS);
  const [isCalculating, setIsCalculating] = useState(false);
  /**
   * "Review answers" loads the question set first when the result came back
   * from storage (a saved result carries no questions). These two keep that
   * fetch visible on the Share tab, where its button lives.
   */
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  /** True only for a review entry this tab pushed, so browser Back lands on results. */
  const reviewPushedRef = useRef(false);
  /** Guards the one automatic question load for a deep link to `?review=1`. */
  const autoReviewRef = useRef(false);
  /**
   * Why the calculation failed, when it did. The results view renders this
   * instead of an empty dashboard, which is what a quota outage used to look
   * like. Cleared on every retry, so the message cannot outlive its failure.
   */
  const [calcError, setCalcError] = useState<{ heading: string; message: string } | null>(null);
  const [compareDenomId, setCompareDenomId] = useState<string | null>(null);
  const [expandedAxis, setExpandedAxis] = useState<string | null>(null);

  // --- COMPASS LANDSCAPE (loaded once for the results view) ---
  // `coordinateRows` stays null until the one shared request settles; an
  // empty list means it failed, which is what the chart reports as no data.
  const [coordinateRows, setCoordinateRows] = useState<CoordinateRow[] | null>(null);
  const [familyMeta, setFamilyMeta] = useState<FamilyMetaMap>({});

  // --- SCREENSHOT REFS ---
  const exportRef = useRef<HTMLDivElement>(null);
  const exportLabelsRef = useRef<HTMLDivElement>(null);
  const exportFingerprintRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingLabels, setIsExportingLabels] = useState(false);
  const [isExportingFingerprint, setIsExportingFingerprint] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // --- ROUTER & MODALS ---
  const router = useRouter();
  const [showBackModal, setShowBackModal] = useState(false);
  const [saveResultsError, setSaveResultsError] = useState<string | null>(null);
  const [showDevModal, setShowDevModal] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false); 
  const [devCode, setDevCode] = useState("");
  const [showSaveToast, setShowSaveToast] = useState(false);
  const triggerSaveToast = useCallback(() => {
    setShowSaveToast(true);
    setTimeout(() => setShowSaveToast(false), 1600);
  }, []);
  // Reads saved results/progress on mount and autosaves progress afterwards.
  useQuizPersistence(quiz, dispatch, triggerSaveToast);
  /**
   * Set when the user leaves the results without saving, so a calculation that
   * is still in flight cannot write the result back after the fact.
   */
  const skipResultsSaveRef = useRef(false);
  /**
   * Where a confirmed exit from the results should land.
   *
   * The header asks for the home page, but the results screen's own links ask
   * for their own destination (the footer's "Changelog", Share's "See what's
   * planned", the feedback card's "see what changed"), and the dialog must not
   * quietly drop the reader somewhere other than the link they clicked. Reset
   * by `closeBackModal`, so a dismissed dialog leaves no stale destination.
   */
  const leaveTargetRef = useRef("/");
  /**
   * Which path produced the results being shown. The moderator/dev "skip to a
   * result" tools call /api/calculate directly, so they mark themselves here and
   * are excluded from completion analytics and the public stats counter.
   */
  const completionSourceRef = useRef<"quiz" | "dev">("quiz");

  // The per-question draft (selection, silence, certainty, tolerance and the
  // opt-in multi-select) belongs to the reducer. Only the disclaimer dialog's
  // visibility is presentation state.
  const [showMultiSelectModal, setShowMultiSelectModal] = useState(false);

  // Enhanced UX state
  const [showCategoryTransition, setShowCategoryTransition] = useState(false);
  const [transitionCategoryName, setTransitionCategoryName] = useState("");

  // --- DERIVED VARIABLES ---
  const totalQuestions = questions.length;
  const currentQuestion = questions[currentQuestionIndex];

  // --- COMPASS LANDSCAPE, DERIVED ---
  // The lookup and the enriched result list are derived from the one raw
  // response rather than stored beside it and written back from an effect.
  const allCoordinates = useMemo(
    () => buildCoordinateMap(coordinateRows ?? [], AXIS_LABELS),
    [coordinateRows]
  );

  const results = useMemo(() => {
    if (allCoordinates.size === 0) return matchResults;
    return matchResults.map((match) => {
      const coord = allCoordinates.get(match.id);
      if (coord && coord.dimCoords && Object.keys(coord.dimCoords).length > 0) {
        return { ...match, dimCoords: coord.dimCoords };
      }
      return match;
    });
  }, [matchResults, allCoordinates]);

  const hasResults = results.length > 0;

  // The route shares one static title, so give the browser history entry (and
  // a screen reader's page announcement) the name of the step that is on
  // screen. The server-rendered title stays as the initial value.
  useEffect(() => {
    let title = "Theological Alignment Quiz | TheoCompass";
    if (currentView === "results") {
      title = "Your Results | Theological Alignment Quiz | TheoCompass";
    } else if (currentView === "review") {
      title = "Review Your Answers | Theological Alignment Quiz | TheoCompass";
    } else if (currentView === "instructions") {
      title = "How to Take the Quiz | TheoCompass";
    } else if (currentView === "quiz" && totalQuestions > 0) {
      title = `Question ${Math.min(currentQuestionIndex + 1, totalQuestions)} of ${totalQuestions} | TheoCompass`;
    }
    const applyTitle = () => {
      if (document.title !== title) document.title = title;
    };
    applyTitle();
    // Next's metadata boundary commits the route's static <title> after this
    // effect has run (and can do so on a later frame after hydration restores
    // saved results). Hold the step-specific title over that commit so the
    // history entry and page announcement keep the name of what is on screen.
    const observer = new MutationObserver(applyTitle);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    const frame = requestAnimationFrame(applyTitle);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [currentView, currentQuestionIndex, totalQuestions]);

  // One landscape load per results visit, shared by the quiz enrichment and
  // every chart instance. Cleanup aborts, so a slow reply cannot write state
  // after the reader has left the results view.
  useEffect(() => {
    if (currentView !== "results" || !hasResults) return;

    const controller = new AbortController();
    const loadLandscape = async () => {
      const [rows, families] = await Promise.allSettled([
        fetchCoordinateRows(undefined, { signal: controller.signal }),
        fetchFamilyMeta({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;

      // Coordinates and captions fail independently: without captions the
      // chart still draws; without coordinates it has nothing to draw.
      if (rows.status === "fulfilled") {
        setCoordinateRows(rows.value);
      } else {
        console.error("Failed to fetch coordinates", rows.reason);
        setCoordinateRows([]);
      }
      if (families.status === "fulfilled") {
        setFamilyMeta(buildFamilyMetaMap(families.value));
      } else {
        console.error("Failed to fetch family metadata", families.reason);
      }
    };
    void loadLandscape();

    return () => controller.abort();
  }, [currentView, hasResults]);

  // Prevent Next.js hydration mismatch
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // ==========================================
  // HANDLERS
  // ==========================================

  /** Open the leave dialog for the results, remembering the destination to honour. */
  const requestLeaveResults = (target: string) => {
    leaveTargetRef.current = target;
    setSaveResultsError(null);
    setShowBackModal(true);
  };

  /** Dialog dismissed: the next exit starts from the home page again. */
  const closeBackModal = () => {
    leaveTargetRef.current = "/";
    setSaveResultsError(null);
    setShowBackModal(false);
  };

  /** Read the remembered destination once, then reset it for the next dialog. */
  const takeLeaveTarget = () => {
    const target = leaveTargetRef.current;
    leaveTargetRef.current = "/";
    setShowBackModal(false);
    return target;
  };

  /**
   * The results-screen links carry `from=results` so the destination can offer
   * "Back to your results". There is nothing to go back to once the reader
   * chooses not to save, so do not keep that promise in the URL we navigate to.
   */
  const withoutFromResults = (target: string) => {
    try {
      const url = new URL(target, window.location.origin);
      if (url.origin !== window.location.origin || url.searchParams.get("from") !== "results") {
        return target;
      }
      url.searchParams.delete("from");
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return target;
    }
  };

  const handleConfirmBack = () => {
    // Every exit that opens this dialog remembers where it was going: the header
    // asks for the home page, a link on the page asks for its own destination.
    // Without the reader, a dialog opened by the footer's "Changelog" would
    // still land on the home page, dropping a click the reader never withdrew.
    router.push(takeLeaveTarget());
  };

  /**
   * Results exit, saved state: the result is already in this browser's storage
   * (the dialog only offers this when `resultsSaved` is true), so there is
   * nothing left to write -- only the autosaved progress key to tidy away.
   */
  const handleLeaveKeepingResults = () => {
    removeStored(QUIZ_PROGRESS_KEY);
    router.push(takeLeaveTarget());
  };

  /**
   * Results exit, unsaved state: write the displayed result through the same
   * helper a normal completion uses, then continue to the link the reader
   * clicked. A failed write keeps the dialog open with an error — leaving would
   * silently discard the result, and saying "saved" would be a lie.
   */
  const handleSaveResultsAndLeave = () => {
    if (matchResults.length === 0) {
      setSaveResultsError("There are no results to save yet. Stay and recalculate, then try again.");
      return;
    }
    const saved = persistFinalResults({
      matches: matchResults,
      familyMatches,
      userDimCoords: userCoords,
      userTolerance,
      userCertainty,
      userLabels,
      selectedMode,
      answeredCount: answeredQuestionCount,
      userAnswers,
    });
    if (!saved) {
      setSaveResultsError(
        "We couldn't save your results in this browser. Check that this site is allowed to store data, then try again.",
      );
      return;
    }
    dispatch({ type: "markResultsSaved" });
    removeStored(QUIZ_PROGRESS_KEY);
    setSaveResultsError(null);
    router.push(takeLeaveTarget());
  };

  /**
   * Results exit, deleting: "Delete saved results" when they were saved, and
   * "Leave without saving" when they were not. Either way the next visit starts
   * fresh.
   */
  const handleLeaveDeletingResults = () => {
    skipResultsSaveRef.current = true;
    removeStored(FINAL_RESULTS_KEY);
    removeStored(QUIZ_PROGRESS_KEY);
    setSaveResultsError(null);
    router.push(withoutFromResults(takeLeaveTarget()));
  };

  /** Remove the review deep-link parameter without adding a history entry. */
  const clearReviewParam = useCallback(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("review")) return;
    url.searchParams.delete("review");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  /**
   * A result restored from storage carries no question list. Load it once
   * before the read-only review can render. The stored result is left alone:
   * reviewing must never turn into editing the live quiz or lose the result.
   */
  const ensureReviewQuestions = useCallback(async (): Promise<boolean> => {
    if (questions.length > 0) return true;
    if (isReviewLoading) return false;
    setIsReviewLoading(true);
    setReviewError(null);
    try {
      const loaded = await fetchQuestions(selectedMode ?? "quick");
      dispatch({ type: "questionsLoaded", questions: loaded });
      return true;
    } catch (err) {
      console.error(err);
      setReviewError(describeQuestionsError(err));
      return false;
    } finally {
      setIsReviewLoading(false);
    }
  }, [isReviewLoading, questions.length, selectedMode]);

  /**
   * "Review answers" opens the read-only review and remembers it in the URL.
   * Browser Back then returns to the results, and a reload reopens the review
   * from the saved result instead of landing in a live quiz.
   */
  const handleReviewAnswers = async () => {
    if (currentView === "review") return;
    if (!(await ensureReviewQuestions())) return;
    setReviewError(null);
    const url = new URL(window.location.href);
    url.searchParams.set("review", "1");
    window.history.pushState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    reviewPushedRef.current = true;
    dispatch({ type: "reviewStarted" });
  };

  /** The persistent "Back to results" control, in the header and at the end. */
  const handleExitReview = useCallback(() => {
    if (reviewPushedRef.current) {
      reviewPushedRef.current = false;
      window.history.back();
    } else {
      const url = new URL(window.location.href);
      url.searchParams.delete("review");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
    dispatch({ type: "backToResults" });
  }, []);

  /**
   * The recovery path from a failed calculation back into the live quiz. Unlike
   * review, this clears the stored result because the round becomes editable
   * again and will write a fresh result when recalculated.
   */
  const handleBackToQuizFromError = () => {
    removeStored(FINAL_RESULTS_KEY);
    clearReviewParam();
    dispatch({ type: "backToQuiz" });
  };

  // Deep link and browser Forward/Back support for `?review=1`. The URL effect
  // handles a direct load (fetch questions, then open the review) and removes a
  // stale parameter when there is no saved result to review.
  useEffect(() => {
    if (!quiz.hydrated) return;
    const wantsReview = new URLSearchParams(window.location.search).get("review") === "1";
    if (!wantsReview) {
      if (currentView === "review") dispatch({ type: "backToResults" });
      return;
    }
    if (currentView === "review") return;
    if (currentView === "results" && Object.keys(userAnswers).length > 0) {
      if (questions.length > 0) {
        dispatch({ type: "reviewStarted" });
        return;
      }
      if (autoReviewRef.current) return;
      autoReviewRef.current = true;
      void ensureReviewQuestions().then((ok) => {
        if (!ok) {
          autoReviewRef.current = false;
          clearReviewParam();
          return;
        }
        dispatch({ type: "reviewStarted" });
      });
      return;
    }
    if (
      currentView === "mode-select" ||
      currentView === "instructions" ||
      currentView === "quiz"
    ) {
      clearReviewParam();
    }
  }, [
    quiz.hydrated,
    currentView,
    questions.length,
    userAnswers,
    ensureReviewQuestions,
    clearReviewParam,
  ]);

  useEffect(() => {
    const handlePopState = () => {
      const wantsReview = new URLSearchParams(window.location.search).get("review") === "1";
      if (!wantsReview) {
        reviewPushedRef.current = false;
        if (currentView === "review") dispatch({ type: "backToResults" });
        return;
      }
      if (currentView === "results" && Object.keys(userAnswers).length > 0) {
        autoReviewRef.current = false;
        if (questions.length > 0) dispatch({ type: "reviewStarted" });
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [currentView, questions.length, userAnswers]);

  /**
   * One gate for every internal link on the results screen.
   *
   * The header buttons already asked before leaving; the links inside the page
   * did not -- the footer's "Changelog", Share's "See what's planned" and the
   * feedback card's "see what changed" took the reader away with no chance to
   * keep the result. Rather than teach three components to ask (and the next
   * link to remember), the results container intercepts the click in the
   * capture phase, before Next's <Link> starts its own navigation, which
   * bails on `defaultPrevented` (next/dist/client/link.js).
   *
   * Clicks that do not take the reader away from the result are left alone:
   * modified clicks (new tab/window), links with a `target` or `download`,
   * `mailto:` and hrefs that resolve to another origin, and in-page anchors
   * such as the dashboard's `#feedback`. A link to this origin is gated however
   * it is spelled -- reduced to a route first, so `/changelog` and a full
   * `https://theocompass.com/changelog` cannot be treated differently.
   *
   * A results screen with nothing on it yet -- a calculation still in flight, or
   * one that failed to return matches -- is gated too. It used to navigate
   * freely on the grounds that there was no result to keep, which meant the one
   * case where the answers are the *only* thing at stake (they live in state,
   * and the progress key was already cleared or was never written) was the case
   * that left without asking. It opens the mid-quiz dialog instead of the
   * results one, because there is no result to save or delete; the message is
   * about the answers, which is what that dialog says.
   */
  const guardResultsLink = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element).closest?.('a[href]');
    if (!anchor || anchor.getAttribute('target') || anchor.hasAttribute('download')) return;

    // A path is the usual spelling, but our own pages are also written out in
    // full in places. A link that resolves to this origin leaves the result
    // whichever way it is spelled, so it is reduced to a path here and asked
    // about like the rest. Anything resolving elsewhere keeps the browser's
    // default -- a new tab is not an exit from the screen.
    const href = anchor.getAttribute('href') ?? '';
    let target = href;
    if (href && !href.startsWith('/') && !href.startsWith('#')) {
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      target = `${url.pathname}${url.search}${url.hash}`;
    }
    if (!target.startsWith('/') || target.startsWith('//')) return;
    event.preventDefault();
    if (process.env.NODE_ENV !== 'production') {
      // A swallowed click looks exactly like a working one until the dialog
      // appears, so leave a trail for whoever is asking why it did not. The
      // match count is the interesting part: zero means the screen had no
      // result to offer, and the leaving dialog is the mid-quiz one.
      console.debug('[results-leave] intercepted link', { href, target, matches: results.length });
    }
    requestLeaveResults(target);
  };

  const handleConfirmDev = () => {
    handleDevAutoFill(); 
    setShowDevModal(false);
  };

  const handleConfirmRestart = () => {
    skipResultsSaveRef.current = false;
    completionSourceRef.current = "quiz";
    // A restart is a fresh start: the previous failure must not greet the new run.
    setCalcError(null);
    setExportError(null);
    removeStored(QUIZ_PROGRESS_KEY);
    removeStored(FINAL_RESULTS_KEY);
    dispatch({ type: "restart" });
    setShowMultiSelectModal(false);
    setShowSpecific(true);
    setActiveOnly(false);
    setShowRestartModal(false);
    clearReviewParam();
  };

  const startInstructions = async (mode: "quick" | "standard" | "deep") => {
    skipResultsSaveRef.current = false;
    completionSourceRef.current = "quiz";
    clearReviewParam();
    dispatch({ type: "startInstructions", mode });
    // The walkthrough keeps its own step while this view stays mounted, so a
    // failed load can be retried without making the reader click through the
    // tutorial again.
    setIsLoading(true);
    setError(null);
    
    try {
      dispatch({ type: "questionsLoaded", questions: await fetchQuestions(mode) });
    } catch (err) {
      console.error(err);
      // A depleted free tier is not something the reader can fix by checking
      // their own setup, so it gets the site-wide explanation instead of the
      // generic one. Neither message repeats what the API said: that belongs
      // in the console above, not on a page a reader has to interpret.
      setError(
        isD1LimitError(err)
          ? `${D1_LIMIT_HEADING}. ${d1LimitMessage(err)}`
          : describeQuestionsError(err)
      );
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * The quiz cannot start before its questions exist. The tutorial's Start
   * button and its skip confirmation both come through here, so a loading or
   * failed fetch cannot drop the reader onto an empty question screen.
   */
  const startQuiz = () => {
    if (isLoading || error || questions.length === 0) return;
    setShowMultiSelectModal(false);
    dispatch({ type: "startQuiz" });
  };

  /**
   * One answer is the rule; several are a deliberate, temporary exception.
   *
   * With multi-select off this behaves exactly as the pre-Phase-0.1 radio did:
   * the new answer replaces the old one and the conviction sliders go back to
   * their defaults. With it on, answers accumulate up to `MAX_MULTI_SELECT`
   * (1..3 -- the cap is enforced here as well as dimmed in the view).
   */
  const handleToggleAnswer = (answerId: string) => {
    dispatch({ type: "toggleAnswer", answerId });
  };

  /**
   * Turns multi-select on for the current question only. The caller is the
   * disclaimer dialog, which is where the reader is told what they are trading
   * away -- the collection is capped, and the mode lapses on Next.
   *
   * A silence is the opposite answer -- "this question is set aside" -- so
   * asking to hold several options clears it. Otherwise the mode would switch
   * on behind a dimmed list that still says "0 / 3 selected".
   */
  const handleEnableMultiSelect = () => {
    dispatch({ type: "enableMultiSelect" });
    setShowMultiSelectModal(false);
  };

  /**
   * Back to one answer. The set collapses to its first pick rather than being
   * silently kept: the payload must never carry selections the UI no longer
   * lets the reader see or edit.
   */
  const handleDisableMultiSelect = () => {
    dispatch({ type: "disableMultiSelect" });
  };

  /**
   * Marks a question as unanswered.
   *
   * Three controls can declare silence. "None of the above" and the neutral
   * fallback both resolve to `apathetic`, while the red fallback records
   * `hostile` (the premise itself is rejected). `source` tells a restored
   * question which of the three rows to light, because the calculation treats
   * the two apathetic paths identically.
   */
  const handleSilenceClick = (
    type: "apathetic" | "hostile",
    source: "answer-none" | "rail" = "rail"
  ) => {
    // The reducer owns the silence/multi-select exclusion, the same-click
    // toggle and the slider presets.
    dispatch({ type: "silenceClick", silenceType: type, source });
  };

  /**
   * "None of the above" is the answer list's last entry. Internally it still
   * resolves to apathetic silence -- the calculation the roadmap asked for --
   * but the reader is given it as its own answer, so only that row lights up
   * and the copy never explains where the number goes.
   */
  const handleNoneOfTheAbove = () => handleSilenceClick("apathetic", "answer-none");

  const toggleInfo = (answerId: string) => {
    dispatch({ type: "toggleInfo", answerId });
  };

  const handleNext = async () => {
    const currentQ = questions[currentQuestionIndex];
    const newAnswers = recordAnswer(userAnswers, currentQ.id, draft);

    if (currentQuestionIndex < questions.length - 1) {
      const nextIndex = currentQuestionIndex + 1;
      const nextQuestion = questions[nextIndex];
      const currentCategory = QUIZ_CATEGORY_LABELS[currentQuestion.category] || currentQuestion.category;
      const nextCategory = QUIZ_CATEGORY_LABELS[nextQuestion?.category] || nextQuestion?.category;
      
      if (nextQuestion && currentCategory !== nextCategory) {
        setTransitionCategoryName(nextCategory);
        setShowCategoryTransition(true);
      }
      
      setShowMultiSelectModal(false);
      dispatch({ type: "next" });
    } else {
      // The calculation owns the results view from here on: it fills the view on
      // success and explains the failure when there is nothing to fill, so
      // `handleNext` only has to record the final answer before handing over.
      setShowMultiSelectModal(false);
      dispatch({ type: "next" });
      void runCalculation(newAnswers);
    }
  };

  /**
   * Requests the calculation and owns the results view.
   *
   * Split out of `handleNext` so the results screen can retry a failed
   * calculation without walking the whole quiz again. Retrying is safe: nothing
   * is persisted, counted or reported until a response is in hand, and
   * `recordQuizCompletion` is keyed by a session id created per call, so a
   * second attempt can never double-count.
   */
  const runCalculation = async (answers: Record<string, UserResponse>) => {
    setIsCalculating(true);
    setCalcError(null);
    setExportError(null);
    dispatch({ type: "calculationStarted" });

    try {
      const data = await calculateResults(answers);
      const answerCount = Object.keys(answers).length;

      // Save before telling the state machine the result exists: the results
      // leave dialog keys its wording off this outcome, so a failed write (or a
      // dev result that is never stored) can never be described as saved.
      let saved = false;
      if (!skipResultsSaveRef.current) {
        saved = persistFinalResults({
          matches: data.matches,
          familyMatches: data.familyMatches || [],
          userDimCoords: data.userDimCoords,
          userTolerance: data.userTolerance ?? 50,
          userCertainty: data.userCertainty ?? 50,
          userLabels: data.userLabels,
          selectedMode,
          answeredCount: answerCount,
          userAnswers: answers,
        });
      }

      dispatch({
        type: "calculationSucceeded",
        data,
        answeredCount: answerCount,
        saved,
      });

      // Dev-generated results are for inspection only: they must not enter
      // product analytics or the public stats below.
      const countsAsStatistic = completionSourceRef.current !== "dev";
      if (countsAsStatistic) {
        trackEvent('quiz_complete', {
          quiz_mode: selectedMode || 'quick',
          questions_answered: answerCount,
          top_match: data.matches[0]?.name || 'unknown',
          top_match_score: data.matches[0]?.matchPercentage || 0,
          user_tolerance: data.userTolerance ?? 50,
          user_certainty: data.userCertainty ?? 50
        });
      }

      removeStored(QUIZ_PROGRESS_KEY);

      // Anonymous completion stat for the landing page. Only normal runs
      // count: the moderator/dev shortcuts mark completionSourceRef as
      // "dev", so a generated result -- even one that replaced an in-flight
      // normal calculation -- is never reported as a real completion.
      // Fire-and-forget: the results screen must never wait on it, and the
      // per-run session id makes a retry harmless.
      if (countsAsStatistic) {
        void recordQuizCompletion({
          sessionId: createQuizSessionId(),
          mode: selectedMode ?? 'quick',
          answeredCount: answerCount,
          topFamily: data.matches[0]?.family ?? null,
          topMatchId: data.matches[0]?.id ?? null,
          topMatchName: data.matches[0]?.name ?? null,
          topMatchScore: data.matches[0]?.matchPercentage ?? null,
          userTolerance: data.userTolerance ?? 50,
          userCertainty: data.userCertainty ?? 50,
        });
      }
    } catch (error) {
      // The results view has nothing to show, so it shows the reason instead of
      // an empty dashboard. A quota failure gets the site-wide explanation;
      // anything else stays generic, because a stack trace helps nobody mid-quiz.
      console.error("API error:", error);
      setCalcError(describeCalculationError(error));
    } finally {
      setIsCalculating(false);
    }
  };

  useEffect(() => {
    if (currentView === "quiz") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [currentQuestionIndex, currentView]);

  /**
   * The question set the developer tools guess answers from.
   *
   * "Skip to a result" is reachable straight after a restart, and a restart
   * empties `questions` (it is what `startInstructions` fills). Guessing from an
   * empty list posted no answers at all: the API refused the request, the
   * results view came up with no matches and no explanation, and what looked
   * like a finished screen was a page with nothing on it. Loading the set here
   * also means the shortcut works from a restored result, where the questions
   * are gone until the quiz is started again.
   *
   * Returns null when the set cannot be loaded, having already put the reason on
   * the results screen -- the same screen and the same copy the quiz itself uses
   * for a failed load.
   */
  const loadDevQuestionPool = async (): Promise<Question[] | null> => {
    if (questions.length > 0) return questions;

    try {
      const pool = await fetchQuestions(selectedMode ?? "quick");
      dispatch({ type: "questionsLoaded", questions: pool });
      return pool;
    } catch (err) {
      console.error(err);
      dispatch({ type: "calculationStarted" });
      setCalcError({ heading: "Results are not ready", message: describeQuestionsError(err) });
      return null;
    }
  };

  const handleDevAutoFill = async () => {
    // A shortcut for inspecting the results screen, not a real completion:
    // mark it so handleNext cannot report this result if it is still in flight.
    completionSourceRef.current = "dev";
    setCalcError(null);
    setIsCalculating(true);

    const pool = await loadDevQuestionPool();
    if (!pool) {
      setIsCalculating(false);
      return;
    }

    const dummyAnswers: Record<string, UserResponse> = {};
    pool.forEach(q => {
      const randomAnswerIndex = Math.floor(Math.random() * q.answers.length);
      const randomCertainty = Math.floor(Math.random() * 4);
      const randomTolerance = Math.floor(Math.random() * 5);
      
      dummyAnswers[q.id] = {
        questionId: q.id,
        answerId: q.answers[randomAnswerIndex].id,
        certainty: randomCertainty,
        tolerance: randomTolerance,
        isSilence: false
      };
    });

    dispatch({ type: "replaceAnswers", answers: dummyAnswers });
    // Only now, with answers in hand: the view is the result's to fill, and it
    // has an error card of its own for a calculation that cannot fill it.
    dispatch({ type: "calculationStarted" });

    try {
      const data = await calculateResults(dummyAnswers);
      dispatch({ type: "calculationSucceeded", data });
    } catch (error) {
      console.error("Failed to calculate:", error);
      setCalcError(describeCalculationError(error));
    } finally {
      setIsCalculating(false);
    }
  };

  const handleDevDenomFill = async (denomId: string) => {
    // Same rule as handleDevAutoFill: generated results stay out of the stats.
    completionSourceRef.current = "dev";
    setCalcError(null);
    setIsCalculating(true);
    dispatch({ type: "calculationStarted" });
    setShowDevModal(false);

    try {
      // The profile is keyed by question id, so the set has to exist before the
      // answers can be matched against it -- and after a restart it does not.
      const pool = await loadDevQuestionPool();
      if (!pool) return;

      // A missing or unknown denomination used to surface as an alert followed by
      // an empty results screen. It belongs on the page instead, in the same error
      // card a failed calculation gets. The answers are cleared first so that
      // "Try again" cannot quietly calculate whatever the last profile left.
      const profileData = await fetchDevProfile(denomId, devCode.trim()).catch((profileError: unknown) => {
        console.error("Dev profile failed:", profileError);
        dispatch({ type: "replaceAnswers", answers: {} });
        throw profileError;
      });

      const finalAnswers: Record<string, UserResponse> = {};
      pool.forEach(q => {
        const response = profileData[q.id];
        if (response) finalAnswers[q.id] = response;
      });

      dispatch({ type: "replaceAnswers", answers: finalAnswers });

      const data = await calculateResults(finalAnswers);
      dispatch({ type: "calculationSucceeded", data });
    } catch (error) {
      console.error("Failed to execute dev test:", error);
      // The gate's own 404 means the deployment refused the access code (or has
      // no DEV_TOOLS_CODE secret), not that the tradition is missing. Say so;
      // the generic calculation card sends the tester looking in the wrong place.
      const codeRefused =
        error instanceof ApiError && error.status === 404 && error.message === "Not found";
      setCalcError(
        codeRefused
          ? {
              heading: "Developer tools are locked",
              message:
                "This deployment did not accept your access code. A live worker needs the DEV_TOOLS_CODE secret, and the code you typed must match it.",
            }
          : describeCalculationError(error)
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const handleBack = () => {
    if (currentQuestionIndex > 0) {
      setShowMultiSelectModal(false);
      dispatch({ type: "back" });
    }
  };

  const handleDownloadFingerprint = async () => {
    const frame = exportFingerprintRef.current;
    if (!frame) {
      setExportError(EXPORT_ERROR_MESSAGE);
      return;
    }
    setIsExportingFingerprint(true);
    setExportError(null);

    try {
      // Nothing is moved on screen first: `_ExportFrame` keeps the report laid
      // out at the document origin, so the clone it becomes is already where a
      // capture can measure it. The crop is that clone's own box. The rasteriser
      // lives in `lib/export-capture`, and what it returns is the frame alone at
      // screen resolution - two device pixels per CSS pixel - whichever browser
      // ran it.
      const canvas = await captureExport(frame);

      await downloadCanvas(canvas, "TheoCompass-Fingerprint.png");

      trackEvent('download_fingerprint_image', {
        quiz_mode: selectedMode || 'quick',
      });

    } catch (err) {
      console.error("Failed to generate fingerprint image", err);
      setExportError(EXPORT_ERROR_MESSAGE);
    } finally {
      setIsExportingFingerprint(false);
    }
  };

  /**
   * Resolves `true` when a PNG reached the browser and `false` when it did not.
   * The results page's "keep a copy" dialog uses the answer to decide whether it
   * may navigate away; ordinary download buttons ignore it.
   */
  const handleDownloadImage = async (): Promise<boolean> => {
    const frame = exportRef.current;
    if (!frame) {
      setExportError(EXPORT_ERROR_MESSAGE);
      return false;
    }
    setIsExporting(true);
    setExportError(null);

    try {
      const canvas = await captureExport(frame);

      await downloadCanvas(canvas, "TheoCompass-Results.png");

      trackEvent('download_results_image', {
        top_match: results[0]?.name || 'unknown',
        top_match_score: results[0]?.matchPercentage || 0,
        quiz_mode: selectedMode || 'quick'
      });

      return true;
    } catch (err) {
      console.error("Failed to generate image", err);
      setExportError(EXPORT_ERROR_MESSAGE);
      return false;
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadLabels = async () => {
    const frame = exportLabelsRef.current;
    if (!frame) {
      setExportError(EXPORT_ERROR_MESSAGE);
      return;
    }
    setIsExportingLabels(true);
    setExportError(null);

    try {
      const canvas = await captureExport(frame);

      await downloadCanvas(canvas, "TheoCompass-Belief-Labels.png");

      trackEvent('download_labels_image', {
        quiz_mode: selectedMode || 'quick',
        // The labels are objects, so join their text: `userLabels.join(',')`
        // sent "[object Object]" once per belief.
        user_labels: userLabels.map(labelText).join(',')
      });

    } catch (err) {
      console.error("Failed to generate labels image", err);
      setExportError(EXPORT_ERROR_MESSAGE);
    } finally {
      setIsExportingLabels(false);
    }
  };

  // Memoize shuffle
  const shuffledAnswers = useMemo(() => {
    if (!currentQuestion || !currentQuestion.answers) return [];
    
    const shuffled = [...currentQuestion.answers];
    
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    
    return shuffled;
  }, [currentQuestion?.id]);

  const displayAnswers = isMounted && currentQuestion 
    ? shuffledAnswers 
    : (currentQuestion?.answers || []);

  // KEYBOARD SHORTCUTS (quiz view only)
  useEffect(() => {
    if (currentView !== "quiz") return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // A dialog owns the keyboard while it is open: the report note must not
      // tick answers behind the scrim, and Escape belongs to the dialog.
      if (isAnyDialogOpen()) return;
      // A focused button owns Enter; without this, opening Context on a
      // question that already has an answer would also advance the quiz.
      if (
        e.key === "Enter" &&
        e.target instanceof HTMLElement &&
        e.target.closest("button, a, [role='button']")
      ) {
        return;
      }
      
      const numKey = parseInt(e.key);
      if (numKey >= 1 && numKey <= displayAnswers.length) {
        e.preventDefault();
        handleToggleAnswer(displayAnswers[numKey - 1].id);
        return;
      }
      
      if (e.key === "Enter" && (selectedAnswers.length > 0 || isSilenceSelected)) {
        e.preventDefault();
        handleNext();
        return;
      }

      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        handleNoneOfTheAbove();
        return;
      }
      // There is deliberately no shortcut for either fallback card: neither
      // has a mnemonic, and both are a single Tab away.
    };
    
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentView,
    displayAnswers,
    selectedAnswers,
    isSilenceSelected,
    silenceType,
    silenceSource,
    certainty,
    tolerance,
    multiSelectEnabled,
  ]);


  // One definition, four return branches. This prop list was pasted into each
  // of them, so adding one meant remembering all four.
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

  // Single shell for every view. The PageHeader stays outside the switch so its
  // props are computed once; the modal host renders once, after the view.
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
        onLogoClick={() => requestLeaveResults('/')}
        onBackClick={currentView === "review" ? handleExitReview : () => requestLeaveResults('/')}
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
          // Anything that is neither the list row nor the red card is the
          // neutral fallback, including a legacy save with no `silenceType`.
          apatheticSelected={
            isSilenceSelected &&
            silenceType !== "hostile" &&
            silenceSource !== "answer-none"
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
