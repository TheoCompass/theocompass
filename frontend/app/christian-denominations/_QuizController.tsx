"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import Image from "next/image";
import { ArrowRight, ChevronLeft } from "lucide-react";
import html2canvas from "html2canvas-pro";
import { DEFAULT_X_AXIS, DEFAULT_Y_AXIS } from "./CompassChart";
import { useRouter } from 'next/navigation';
import { labelText, type Label } from "./TheologicalLabelCloud";
import { trackEvent } from '../../lib/gtag';
import { calculateResults, createQuizSessionId, fetchQuestions, recordQuizCompletion } from '../../lib/api';
import {
  D1_LIMIT_HEADING,
  D1_LIMIT_QUIZ_NOTE,
  d1LimitMessage,
  isD1LimitError,
} from '../../lib/d1-limit';
import { APP_STAGE } from '../../lib/site';
import type { Question, UserResponse } from './_types';
import { Heading } from '../_components/_Heading';
import {
  AXIS_LABELS,
  CERTAINTY_LABELS,
  CERTAINTY_SHORT,
  FINGERPRINT_CATEGORIES,
  MAX_MULTI_SELECT,
  QUIZ_CATEGORY_LABELS,
  TOLERANCE_LABELS,
  TOLERANCE_SHORT,
  TOLERANCE_DESCRIPTIONS,
} from './_constants';
import { filterDenomsByActive, filterFamiliesByActive, normalizeAxisKey } from './_helpers';
import { Button } from '../_components/_Button';
import { SiteFooter } from '../_components/_SiteFooter';
import { PageHeader } from './_components/_PageHeader';
import { isAnyDialogOpen } from '../_components/_Dialog';
import { Modals } from './_components/_Modals';
import { ModeSelectCards } from './_components/_ModeSelectCards';
import { ChoiceCard } from './_components/_ChoiceCard';
import { SILENCE_COPY, SilenceCard } from './_components/_SilenceCard';
import { AxisSlider, QuizQuestionView } from './_components/_QuizQuestionView';
import { ResultsDashboard } from './_components/_ResultsDashboard';
import { PostQuizFeedback } from './_components/_PostQuizFeedback';
import ExportCard from './_components/_ExportCard';
import ExportLabelsCard from './_components/_ExportLabelsCard';
import ExportFingerprintCard from './_components/_ExportFingerprintCard';

/**
 * The one definition of what a finished quiz looks like in localStorage.
 *
 * `handleNext` and the results page's "Save results" exit both write through
 * here, so the key and the stored shape cannot drift apart.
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
}) {
  try {
    localStorage.setItem(
      "theocompass_final_results",
      JSON.stringify({ ...snapshot, timestamp: new Date().getTime() })
    );
  } catch (err) {
    console.error("Failed to save results", err);
  }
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
  if (error instanceof TypeError) {
    return "We couldn't reach TheoCompass. Check your connection, then try again.";
  }
  return "The questions could not be loaded just now. Please try again in a moment.";
}

/**
 * The tutorial's sample question, copied verbatim from GOD_01.
 *
 * The reader is about to operate the real controls: a picture of a radio card
 * teaches nothing about the Context disclosure. Three of the ten real answers
 * keep the demo compact without inventing placeholder copy.
 */
const TUTORIAL_SAMPLE = {
  question: "Which statement best describes your understanding of the Godhead?",
  options: [
    {
      id: "GOD_01_A01",
      text: "One God existing as three distinct, co-equal persons",
      desc: "God is one being in three co-equal, co-eternal, and consubstantial persons: Father, Son, and Holy Spirit.",
    },
    {
      id: "GOD_01_A02",
      text: "One God who plays three different roles or modes",
      desc: "God is one person who has manifested in three different modes or roles: Father, Son, and Holy Spirit.",
    },
    {
      id: "GOD_01_A03",
      text: "Two divine persons (Father & Son); the Spirit is power",
      desc: "The Godhead consists of two co-eternal persons, the Father and the Son, while the Holy Spirit is God's power or influence.",
    },
  ],
} as const;

export default function QuizController() {
  // --- APP STATE ---
  const [currentView, setCurrentView] = useState<"mode-select" | "instructions" | "quiz" | "results">("mode-select");
  const [selectedMode, setSelectedMode] = useState<"quick" | "standard" | "deep" | null>(null);
  const [isMounted, setIsMounted] = useState(false);

  // --- DATA STATE ---
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answeredQuestionCount, setAnsweredQuestionCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // --- QUIZ STATE ---
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<string, UserResponse>>({}); 

  // --- LOCAL STORAGE & HYDRATION STATE ---
  const [isLoaded, setIsLoaded] = useState(false);

  // --- RESULTS STATE ---
  const [results, setResults] = useState<any[]>([]);
  const [familyMatches, setFamilyMatches] = useState<any[]>([]);
  const [userCoords, setUserCoords] = useState<Record<string, number>>({});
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
  const [userTolerance, setUserTolerance] = useState<number>(50);
  // 14th axis: separate meta-axis computed server-side (priority-weighted avg of C).
  const [userCertainty, setUserCertainty] = useState<number>(50);
  const [userLabels, setUserLabels] = useState<Label[]>([]);
  const [isCalculating, setIsCalculating] = useState(false);
  /**
   * Why the calculation failed, when it did. The results view renders this
   * instead of an empty dashboard, which is what a quota outage used to look
   * like. Cleared on every retry, so the message cannot outlive its failure.
   */
  const [calcError, setCalcError] = useState<{ heading: string; message: string } | null>(null);
  const [compareDenomId, setCompareDenomId] = useState<string | null>(null);
  const [expandedAxis, setExpandedAxis] = useState<string | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // --- COORDINATES LOOKUP (for comparison) ---
  const [allCoordinates, setAllCoordinates] = useState<Map<string, {
    name: string;
    family: string;
    dimCoords: Record<string, number>;
    isActive?: boolean;
    estMembers?: number | null;
  }>>(new Map());

  // --- SCREENSHOT REFS ---
  const exportRef = useRef<HTMLDivElement>(null);
  const exportLabelsRef = useRef<HTMLDivElement>(null);
  const exportFingerprintRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingLabels, setIsExportingLabels] = useState(false);
  const [isExportingFingerprint, setIsExportingFingerprint] = useState(false);

  // --- ROUTER & MODALS ---
  const router = useRouter();
  const [showBackModal, setShowBackModal] = useState(false);
  const [showDevModal, setShowDevModal] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false); 
  const [devCode, setDevCode] = useState("");
  const [showSaveToast, setShowSaveToast] = useState(false);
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

  // Instructions view state. Every demo is live, so the reader practices on
  // the same controls the quiz uses instead of reading about them.
  const [tutorialStep, setTutorialStep] = useState(0);
  const [tutorialChoice, setTutorialChoice] = useState<string | null>(null);
  /**
   * The multi-select demo's own pair of switches, mirroring the quiz's opt-in:
   * off until the reader presses the button, capped at `MAX_MULTI_SELECT`, and
   * collapsed back to one answer when they turn it off. Kept apart from
   * `tutorialChoice` so step 1 and step 2 cannot edit each other's demo.
   */
  const [tutorialMultiSelect, setTutorialMultiSelect] = useState(false);
  const [tutorialMultiChoices, setTutorialMultiChoices] = useState<string[]>([]);
  const [tutorialInfoOpen, setTutorialInfoOpen] = useState<string | null>(null);
  const [tutorialCertainty, setTutorialCertainty] = useState(2);
  const [tutorialTolerance, setTutorialTolerance] = useState(2);
  const [tutorialSilence, setTutorialSilence] = useState<
    "none" | "apathetic" | "hostile" | null
  >(null);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);

  // Current question temporary state
  const [selectedAnswers, setSelectedAnswers] = useState<string[]>([]);
  const [expandedInfo, setExpandedInfo] = useState<string | null>(null);
  const [isSilenceSelected, setIsSilenceSelected] = useState(false);
  const [silenceType, setSilenceType] = useState<"apathetic" | "hostile" | null>(null);
  /**
   * Multi-select is opt-in and dies with the question: off here, opened by a
   * disclaimer dialog, and turned off again for the next question by
   * `resetQuestionState`. Never persisted -- `restoreQuestionState` re-derives
   * it from the saved answer set.
   */
  const [multiSelectEnabled, setMultiSelectEnabled] = useState(false);
  const [showMultiSelectModal, setShowMultiSelectModal] = useState(false);
  /**
   * Which control declared silence. "None of the above", the neutral fallback
   * and the red fallback are three different answers on screen, so the UI has
   * to remember which one was used to light the right row. (`rail` is the
   * saved value for either fallback card; the name predates the second card
   * and is kept for existing progress payloads.)
   */
  const [silenceSource, setSilenceSource] = useState<"answer-none" | "rail" | null>(null);
  const [certainty, setCertainty] = useState(2); 
  const [tolerance, setTolerance] = useState(2);

  // Enhanced UX state
  const [showCategoryTransition, setShowCategoryTransition] = useState(false);
  const [transitionCategoryName, setTransitionCategoryName] = useState("");

  // --- DERIVED VARIABLES ---
  const totalQuestions = questions.length;
  const currentQuestion = questions[currentQuestionIndex];

  // --- FETCH COORDINATES & MERGE INTO RESULTS ---
  useEffect(() => {
    if (currentView !== "results" || results.length === 0) return;

    const fetchCoordinates = async () => {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL!;
        const res = await fetch(`${apiUrl}/api/coordinates`);
        if (!res.ok) return;
        const rows: any[] = await res.json();

        const map = new Map<string, {
          name: string;
          family: string;
          dimCoords: Record<string, number>;
          isActive?: boolean;
          estMembers?: number | null;
        }>();

        for (const row of rows) {
          if (row.mode !== "quick") continue;
          const denomId = row.denomination_id;
          if (map.has(denomId)) continue;

          const dimCoords: Record<string, number> = {};
          for (const key of Object.keys(row)) {
            if (key.endsWith("_avg")) {
              const shortKey = normalizeAxisKey(key);
              if (AXIS_LABELS[shortKey]) {
                dimCoords[shortKey] = row[key];
              }
            }
            if (key === "tolerance_score") {
              dimCoords["tolerance"] = row[key];
            }
            if (key === "certainty_score") {
              dimCoords["certainty"] = row[key];
            }
          }

          map.set(denomId, {
            name: row.name || denomId,
            family: row.family || "",
            dimCoords,
            isActive: row.is_active === 1 || row.is_active === true,
            estMembers: row.est_members_global ?? null,
          });
        }

        setAllCoordinates(map);

        const enriched = results.map((r: any) => {
          const coord = map.get(r.id);
          if (coord && coord.dimCoords && Object.keys(coord.dimCoords).length > 0) {
            return { ...r, dimCoords: coord.dimCoords };
          }
          return r;
        });
        setResults(enriched);
      } catch (err) {
        console.error("Failed to fetch coordinates", err);
      }
    };

    fetchCoordinates();
  }, [currentView, results.length]);

  // --- LOCAL STORAGE LOGIC ---

  // 1. INITIAL LOAD (Runs once on mount)
  useEffect(() => {
    const savedResults = localStorage.getItem('theocompass_final_results');
    if (savedResults) {
      try {
        const data = JSON.parse(savedResults);
        // A partial or older payload must fall through to the saved answers
        // below instead of rendering a results view with no matches in it.
        if (Array.isArray(data.matches) && data.matches.length > 0) {
          setResults(data.matches);
          setFamilyMatches(Array.isArray(data.familyMatches) ? data.familyMatches : []);
          setUserCoords(data.userDimCoords ?? {});
          setUserTolerance(data.userTolerance ?? 50);
          setUserCertainty(data.userCertainty ?? 50);
          setUserLabels(Array.isArray(data.userLabels) ? data.userLabels : []);
          setSelectedMode(data.selectedMode || null);
          setAnsweredQuestionCount(data.answeredCount || 0);
          setCurrentView("results");
          setIsLoaded(true);
          return;
        }
      } catch (e) {
        console.error("Failed to load saved results", e);
      }
    }

    const savedData = localStorage.getItem('theocompass_quiz_progress');
    if (savedData) {
      try {
        const data = JSON.parse(savedData);
        if (data.questions && data.questions.length > 0) {
          setQuestions(data.questions);
          setUserAnswers(data.userAnswers);
          setCurrentQuestionIndex(data.currentQuestionIndex || 0);
          setSelectedMode(data.selectedMode || null);
          setCurrentView("quiz");
        }
      } catch (e) {
        console.error("Failed to load saved progress", e);
      }
    }
    
    setIsLoaded(true);
  }, []);

  // 2. SAVE QUIZ PROGRESS (Runs when quiz data changes)
  useEffect(() => {
    if (isLoaded && currentView === "quiz" && questions.length > 0 && Object.keys(userAnswers).length > 0) {
      const dataToSave = {
        questions,
        userAnswers,
        currentQuestionIndex,
        selectedMode
      };
      localStorage.setItem('theocompass_quiz_progress', JSON.stringify(dataToSave));
      triggerSaveToast();
    }
  }, [isLoaded, currentView, questions, userAnswers, currentQuestionIndex, selectedMode]);

  // 3. SYNC UI STATE (Restores visual state for current question after refresh)
  useEffect(() => {
    if (currentView === "quiz" && currentQuestion && userAnswers[currentQuestion.id]) {
      restoreQuestionState(userAnswers[currentQuestion.id]);
    } else if (currentView === "quiz") {
      resetQuestionState();
    }
  }, [currentQuestionIndex, currentView, userAnswers]);

  // 4. Prevent Next.js hydration mismatch
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // ==========================================
  // HANDLERS
  // ==========================================

  /** Open the leave dialog for the results, remembering the destination to honour. */
  const requestLeaveResults = (target: string) => {
    leaveTargetRef.current = target;
    setShowBackModal(true);
  };

  /** Dialog dismissed: the next exit starts from the home page again. */
  const closeBackModal = () => {
    leaveTargetRef.current = "/";
    setShowBackModal(false);
  };

  /** Read the remembered destination once, then reset it for the next dialog. */
  const takeLeaveTarget = () => {
    const target = leaveTargetRef.current;
    leaveTargetRef.current = "/";
    setShowBackModal(false);
    return target;
  };

  const handleConfirmBack = () => {
    // Every exit that opens this dialog remembers where it was going: the header
    // asks for the home page, a link on the page asks for its own destination.
    // Without the reader, a dialog opened by the footer's "Changelog" would
    // still land on the home page, dropping a click the reader never withdrew.
    router.push(takeLeaveTarget());
  };

  /**
   * Results exit, option one: keep the finished result in this browser, then
   * continue to wherever the reader was heading. The start screen reads this
   * key and opens on the results.
   */
  const handleSaveResultsAndLeave = () => {
    if (results.length > 0) {
      persistFinalResults({
        matches: results,
        familyMatches,
        userDimCoords: userCoords,
        userTolerance,
        userCertainty,
        userLabels,
        selectedMode,
        answeredCount: answeredQuestionCount || questions.length,
      });
      // Only once a result actually exists: on a failed calculation "Save
      // results" would otherwise delete the answers it failed to summarise,
      // making the next visit empty.
      localStorage.removeItem('theocompass_quiz_progress');
    }
    router.push(takeLeaveTarget());
  };

  /** Results exit, option two: forget the result so the next visit starts fresh. */
  const handleDiscardResultsAndLeave = () => {
    skipResultsSaveRef.current = true;
    localStorage.removeItem('theocompass_final_results');
    localStorage.removeItem('theocompass_quiz_progress');
    router.push(takeLeaveTarget());
  };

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
    localStorage.removeItem('theocompass_quiz_progress');
    localStorage.removeItem('theocompass_final_results');
    setCurrentView("mode-select");
    resetQuestionState();
    setUserAnswers({});
    setCurrentQuestionIndex(0);
    setQuestions([]);
    setResults([]);
    setFamilyMatches([]);
    setUserCoords({});
    setUserTolerance(50);
    setUserCertainty(50);
    setUserLabels([]);
    setShowSpecific(true);
    setActiveOnly(false);
    setShowRestartModal(false);
  };

  const startInstructions = async (mode: "quick" | "standard" | "deep") => {
    skipResultsSaveRef.current = false;
    completionSourceRef.current = "quiz";
    setSelectedMode(mode);
    setCurrentView("instructions");
    setShowSkipConfirm(false);
    // The step itself is left where it was: a reader who already reviewed the
    // tutorial should not be made to click through again (e.g. after a load
    // error).
    setIsLoading(true);
    setError(null);
    
    try {
      setQuestions(await fetchQuestions(mode));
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
    setShowSkipConfirm(false);
    setCurrentView("quiz");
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
    setIsSilenceSelected(false);
    setSilenceType(null);
    setSilenceSource(null);

    if (!multiSelectEnabled) {
      setSelectedAnswers([answerId]);
      setCertainty(2);
      setTolerance(2);
      return;
    }

    const alreadySelected = selectedAnswers.includes(answerId);
    if (!alreadySelected && selectedAnswers.length >= MAX_MULTI_SELECT) return;

    const next = alreadySelected
      ? selectedAnswers.filter(id => id !== answerId)
      : [...selectedAnswers, answerId];

    setSelectedAnswers(next);

    // Reset the conviction defaults only when the answer set goes empty <-> first
    // pick. Toggling a second option used to wipe sliders the reader had moved.
    if (next.length === 0) {
      setCertainty(2);
      setTolerance(2);
    }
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
    if (isSilenceSelected) handleClearSilence();
    setMultiSelectEnabled(true);
    setShowMultiSelectModal(false);
  };

  /**
   * Back to one answer. The set collapses to its first pick rather than being
   * silently kept: the payload must never carry selections the UI no longer
   * lets the reader see or edit.
   */
  const handleDisableMultiSelect = () => {
    setMultiSelectEnabled(false);
    setSelectedAnswers(prev => prev.slice(0, 1));
  };

  const triggerSaveToast = () => {
    setShowSaveToast(true);
    setTimeout(() => setShowSaveToast(false), 1600);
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
    // Silence and multi-select describe different things; keeping the wider
    // mode alive with zero answers would leave a "0 / 3 selected" control
    // floating under a question the reader has just set aside.
    setMultiSelectEnabled(false);

    if (isSilenceSelected && silenceType === type && silenceSource === source) {
      setIsSilenceSelected(false);
      setSilenceType(null);
      setSilenceSource(null);
      setSelectedAnswers([]);
      setCertainty(2);
      setTolerance(2);
      return;
    }
    // Silence and affirmations are mutually exclusive: the engine ignores any
    // selections on a silenced question, so the UI must not imply otherwise.
    setSelectedAnswers([]);
    // The list stays in place; only an open Context panel closes with the
    // selection, so the panel does not sit open under a row that is now set
    // back.
    setExpandedInfo(null);
    setIsSilenceSelected(true);
    setSilenceType(type);
    setSilenceSource(source);
    
    if (type === "apathetic") {
      setCertainty(0); 
      setTolerance(2); 
    } else if (type === "hostile") {
      setCertainty(3); 
      setTolerance(1); 
    }
  };

  /**
   * "None of the above" is the answer list's last entry. Internally it still
   * resolves to apathetic silence -- the calculation the roadmap asked for --
   * but the reader is given it as its own answer, so only that row lights up
   * and the copy never explains where the number goes.
   */
  const handleNoneOfTheAbove = () => handleSilenceClick("apathetic", "answer-none");

  /**
   * Clears the fallback without choosing anything, returning the section to
   * the neutral, unanswered state rather than silently keeping the fallback.
   */
  const handleClearSilence = () => {
    setSelectedAnswers([]);
    setExpandedInfo(null);
    setIsSilenceSelected(false);
    setSilenceType(null);
    setSilenceSource(null);
    setCertainty(2);
    setTolerance(2);
  };

  const toggleInfo = (answerId: string) => {
    setExpandedInfo((previous) => (previous === answerId ? null : answerId));
  };

  const handleNext = async () => {
    const currentQ = questions[currentQuestionIndex];
    const newAnswers = { ...userAnswers };
    
    newAnswers[currentQ.id] = {
      questionId: currentQ.id,
      // Primary id stays the first selection so older readers of the payload
      // (and the pre-multi-select engine) keep working.
      answerId: isSilenceSelected
        ? `silence_${silenceType}`
        : (selectedAnswers[0] || "skipped"),
      answerIds: isSilenceSelected ? [] : selectedAnswers.slice(0, MAX_MULTI_SELECT),
      certainty,
      tolerance,
      isSilence: isSilenceSelected,
      silenceType: silenceType || undefined,
      // UI provenance only -- which control declared the silence, so a restored
      // question can light the row the reader actually pressed.
      silenceSource: isSilenceSelected ? (silenceSource ?? undefined) : undefined
    };
    
    setUserAnswers(newAnswers);

    if (currentQuestionIndex < questions.length - 1) {
      const nextIndex = currentQuestionIndex + 1;
      const nextQuestion = questions[nextIndex];
      const currentCategory = QUIZ_CATEGORY_LABELS[currentQuestion.category] || currentQuestion.category;
      const nextCategory = QUIZ_CATEGORY_LABELS[nextQuestion?.category] || nextQuestion?.category;
      
      if (nextQuestion && currentCategory !== nextCategory) {
        setTransitionCategoryName(nextCategory);
        setShowCategoryTransition(true);
      }
      
      setCurrentQuestionIndex(nextIndex);
    } else {
      // The calculation owns the results view from here on: it fills the view on
      // success and explains the failure when there is nothing to fill, so
      // `handleNext` only has to record the final answer before handing over.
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
    setCurrentView("results");

    try {
      const data = await calculateResults(answers);

      setResults(data.matches);
      setFamilyMatches(data.familyMatches || []);
      setUserCoords(data.userDimCoords || {});
      setUserTolerance(data.userTolerance ?? 50);
      setUserCertainty(data.userCertainty ?? 50);
      setUserLabels(data.userLabels || []);

      // Dev-generated results are for inspection only: they must not enter
      // product analytics or the public stats below.
      const countsAsStatistic = completionSourceRef.current !== "dev";
      if (countsAsStatistic) {
        trackEvent('quiz_complete', {
          quiz_mode: selectedMode || 'quick',
          questions_answered: Object.keys(answers).length,
          top_match: data.matches[0]?.name || 'unknown',
          top_match_score: data.matches[0]?.matchPercentage || 0,
          user_tolerance: data.userTolerance ?? 50,
          user_certainty: data.userCertainty ?? 50
        });
      }

      const answerCount = Object.keys(answers).length;
      setAnsweredQuestionCount(answerCount);

      if (!skipResultsSaveRef.current) {
        persistFinalResults({
          matches: data.matches,
          familyMatches: data.familyMatches || [],
          userDimCoords: data.userDimCoords,
          userTolerance: data.userTolerance ?? 50,
          userCertainty: data.userCertainty ?? 50,
          userLabels: data.userLabels,
          selectedMode,
          answeredCount: answerCount,
        });
      }

      localStorage.removeItem('theocompass_quiz_progress');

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
      setQuestions(pool);
      return pool;
    } catch (err) {
      console.error(err);
      setCurrentView("results");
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

    setUserAnswers(dummyAnswers);
    // Only now, with answers in hand: the view is the result's to fill, and it
    // has an error card of its own for a calculation that cannot fill it.
    setCurrentView('results');

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8787";

    try {
      const res = await fetch(`${apiUrl}/api/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dummyAnswers)
      });
      const data = await res.json();
      
      if (data.status === 'success') {
        setResults(data.matches);
        setFamilyMatches(data.familyMatches || []);
        setUserCoords(data.userDimCoords);
        setUserTolerance(data.userTolerance ?? 50);
        setUserCertainty(data.userCertainty ?? 50);
        setUserLabels(data.userLabels);
      } else {
        console.error("Calculation failed:", data.error);
        setCalcError(describeCalculationError(data.error));
      }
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
    setCurrentView('results');
    setShowDevModal(false);

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8787";

    try {
      // The profile is keyed by question id, so the set has to exist before the
      // answers can be matched against it -- and after a restart it does not.
      const pool = await loadDevQuestionPool();
      if (!pool) return;

      const profileRes = await fetch(`${apiUrl}/api/dev/profile?id=${denomId}`);
      const profileData = await profileRes.json();

      // A missing or unknown denomination used to surface as an alert followed by
      // an empty results screen. It belongs on the page instead, in the same error
      // card a failed calculation gets. The answers are cleared first so that
      // "Try again" cannot quietly calculate whatever the last profile left.
      if (!profileRes.ok || profileData.error) {
        const reason = profileData.error || profileRes.statusText;
        console.error("Dev profile failed:", reason);
        setUserAnswers({});
        throw new Error(reason || "The denomination profile could not be loaded");
      }

      const finalAnswers: Record<string, UserResponse> = {};
      pool.forEach(q => {
        if (profileData[q.id]) {
          finalAnswers[q.id] = profileData[q.id];
        }
      });

      setUserAnswers(finalAnswers);

      const calcRes = await fetch(`${apiUrl}/api/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalAnswers)
      });
      const data = await calcRes.json();
      
      if (data.status === 'success') {
        setResults(data.matches);
        setFamilyMatches(data.familyMatches || []);
        setUserCoords(data.userDimCoords);
        setUserTolerance(data.userTolerance ?? 50);
        setUserCertainty(data.userCertainty ?? 50);
        setUserLabels(data.userLabels);
      } else {
        console.error("Calculation failed:", data.error);
        setCalcError(describeCalculationError(data.error));
      }
    } catch (error) {
      console.error("Failed to execute dev test:", error);
      setCalcError(describeCalculationError(error));
    } finally {
      setIsCalculating(false);
    }
  };

  const handleBack = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1);
    }
  };

  const resetQuestionState = () => {
    setSelectedAnswers([]);
    setExpandedInfo(null);
    setIsSilenceSelected(false);
    setSilenceType(null);
    setSilenceSource(null);
    setCertainty(2);
    setTolerance(2);
    // Multi-select is per question: the next question opens as a single-choice
    // list, and the reader has to ask for the wider mode again.
    setMultiSelectEnabled(false);
    setShowMultiSelectModal(false);
  };

  const restoreQuestionState = (savedAns: UserResponse) => {
    // Progress saved before multi-select only stored `answerId`, and silence
    // stored a "silence_apathetic" sentinel there, so both need guarding.
    const restoredAnswers = (
      savedAns.isSilence
        ? []
        : savedAns.answerIds && savedAns.answerIds.length > 0
          ? savedAns.answerIds
          : savedAns.answerId && savedAns.answerId !== "skipped"
            ? [savedAns.answerId]
            : []
      // A payload written before the cap existed could carry more than three;
      // slice here so the counter can never read "5 / 3".
    ).slice(0, MAX_MULTI_SELECT);

    setSelectedAnswers(restoredAnswers);
    setCertainty(savedAns.certainty);
    setTolerance(savedAns.tolerance);
    setIsSilenceSelected(savedAns.isSilence);
    // A save from before `silenceType` existed still needs a concrete type:
    // otherwise Next would write the sentinel `silence_null` into the payload.
    setSilenceType(
      savedAns.silenceType ?? (savedAns.isSilence ? "apathetic" : null),
    );
    // Legacy saves predate the field and could only have used the rail.
    setSilenceSource(savedAns.isSilence ? (savedAns.silenceSource ?? "rail") : null);
    // A saved question with several answers can only be edited (or even read
    // honestly) in multi-select, so the mode follows the data here. Every other
    // question restores as single-choice.
    setMultiSelectEnabled(restoredAnswers.length > 1);
    setExpandedInfo(null);
  };

  const handleDownloadFingerprint = async () => {
    if (!exportFingerprintRef.current) return;
    setIsExportingFingerprint(true);
    
    try {
      exportFingerprintRef.current.style.position = 'static';
      exportFingerprintRef.current.style.left = 'auto';
      
      const canvas = await html2canvas(exportFingerprintRef.current, {
        scale: 2, 
        useCORS: true,
        backgroundColor: "#ffffff",
      });
      
      const dataURL = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = "TheoCompass-Fingerprint.png";
      link.href = dataURL;
      link.click();

      trackEvent('download_fingerprint_image', {
        quiz_mode: selectedMode || 'quick',
      });

    } catch (err) {
      console.error("Failed to generate fingerprint image", err);
    } finally {
      if (exportFingerprintRef.current) {
        exportFingerprintRef.current.style.position = 'absolute';
        exportFingerprintRef.current.style.left = '-9999px';
      }
      setIsExportingFingerprint(false);
    }
  };

  const handleDownloadImage = async () => {
    if (!exportRef.current) return;
    setIsExporting(true);
    
    try {
      exportRef.current.style.position = 'static';
      exportRef.current.style.left = 'auto';
      
      const canvas = await html2canvas(exportRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
      });
      
      const dataURL = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = "TheoCompass-Results.png";
      link.href = dataURL;
      link.click();

      trackEvent('download_results_image', {
        top_match: results[0]?.name || 'unknown',
        top_match_score: results[0]?.matchPercentage || 0,
        quiz_mode: selectedMode || 'quick'
      });

    } catch (err) {
      console.error("Failed to generate image", err);
    } finally {
      if (exportRef.current) {
        exportRef.current.style.position = 'absolute';
        exportRef.current.style.left = '-9999px';
      }
      setIsExporting(false);
    }
  };

  const handleDownloadLabels = async () => {
    if (!exportLabelsRef.current) return;
    setIsExportingLabels(true);
    
    try {
      exportLabelsRef.current.style.position = 'static';
      exportLabelsRef.current.style.left = 'auto';
      
      const canvas = await html2canvas(exportLabelsRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
      });
      
      const dataURL = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = "TheoCompass-Belief-Labels.png";
      link.href = dataURL;
      link.click();

      trackEvent('download_labels_image', {
        quiz_mode: selectedMode || 'quick',
        // The labels are objects, so join their text: `userLabels.join(',')`
        // sent "[object Object]" once per belief.
        user_labels: userLabels.map(labelText).join(',')
      });

    } catch (err) {
      console.error("Failed to generate labels image", err);
    } finally {
      if (exportLabelsRef.current) {
        exportLabelsRef.current.style.position = 'absolute';
        exportLabelsRef.current.style.left = '-9999px';
      }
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
      onSaveAndLeave={handleSaveResultsAndLeave}
      onDiscardAndLeave={handleDiscardResultsAndLeave}
    />
  );

  // ==========================================
  // VIEW 1: MODE SELECT
  // ==========================================
  if (currentView === "mode-select") {
    const savedData = typeof window !== 'undefined' ? localStorage.getItem('theocompass_quiz_progress') : null;
    let savedMode: string | null = null;
    if (savedData && isMounted) {
      try {
        const parsed = JSON.parse(savedData);
        savedMode = parsed.selectedMode || null;
      } catch {}
    }

    return (
      <div className="min-h-screen bg-paper flex flex-col font-sans text-ink">
        <PageHeader
          showRestart={false}
          onLogoClick={() => requestLeaveResults('/')}
          onTitleClick={() => requestLeaveResults('/')}
          onBackClick={() => requestLeaveResults('/')}
          onRestartClick={() => setShowRestartModal(true)}
        />

        {modals}
        <main id="main-content" className="flex-grow flex flex-col items-center justify-center p-6 max-w-4xl mx-auto animate-fade-in-up">
          <span className="meta">TheoCompass · {APP_STAGE}</span>
          <Heading level={1} size="heading" className="mt-2 mb-3 text-center text-ink">
            How deep do you want to go?
          </Heading>
          <p className="mb-8 max-w-xl text-center text-body leading-relaxed text-ink-soft">
            30 to 120 questions on the doctrines that separate traditions. Progress
            is saved automatically.
          </p>

          <ModeSelectCards savedMode={savedMode} onSelectQuick={() => startInstructions("quick")} />
        </main>
      </div>
    );
  }

  // ==========================================
  // VIEW 2: INSTRUCTIONS
  // ==========================================
  if (currentView === "instructions") {
    const toggleTutorialSilence = (next: "none" | "apathetic" | "hostile") => {
      setTutorialSilence((current) => (current === next ? null : next));
    };
    /**
     * The same three rules as `handleToggleAnswer`: a pick replaces the old one
     * with the mode off, accumulates up to the cap with it on, and clicking a
     * chosen card un-chooses it.
     */
    const toggleTutorialMultiChoice = (answerId: string) => {
      setTutorialMultiChoices((current) => {
        if (!tutorialMultiSelect) return [answerId];
        if (current.includes(answerId)) {
          return current.filter((id) => id !== answerId);
        }
        if (current.length >= MAX_MULTI_SELECT) return current;
        return [...current, answerId];
      });
    };
    const disableTutorialMultiSelect = () => {
      setTutorialMultiSelect(false);
      setTutorialMultiChoices((current) => current.slice(0, 1));
    };
    const goToTutorialStep = (next: number) => {
      setShowSkipConfirm(false);
      setTutorialStep(next);
    };

    const steps = [
      {
        title: "Choose an answer",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              Pick the answer closest to what you hold.{" "}
              <strong className="font-medium text-ink">Context</strong> opens a
              definition without selecting it.
            </p>
            <div className="mt-4 rounded-card border border-rule bg-paper p-4">
              <p className="meta">Sample from the quiz</p>
              <p className="mt-2 text-body font-medium text-ink">
                {TUTORIAL_SAMPLE.question}
              </p>
              <div
                role="radiogroup"
                aria-label="Sample answers"
                className="mt-4 flex flex-col gap-2"
              >
                {TUTORIAL_SAMPLE.options.map((option) => (
                  <ChoiceCard
                    key={option.id}
                    title={option.text}
                    selected={tutorialChoice === option.id}
                    onSelect={() =>
                      setTutorialChoice((current) =>
                        current === option.id ? null : option.id,
                      )
                    }
                    info={option.desc}
                    infoOpen={tutorialInfoOpen === option.id}
                    onToggleInfo={() =>
                      setTutorialInfoOpen((current) =>
                        current === option.id ? null : option.id,
                      )
                    }
                  />
                ))}
              </div>
              <p
                role="status"
                aria-live="polite"
                className="mt-3 text-body leading-snug text-ink-muted"
              >
                {tutorialChoice
                  ? "Selected. Context can open and close without changing that."
                  : "Try a card and its Context link."}
              </p>
            </div>
          </div>
        ),
      },
      {
        title: "Hold more than one",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              One answer scores sharpest. If more than one fits, press{" "}
              <strong className="font-medium text-ink">Hold more than one?</strong>{" "}
              and pick up to {MAX_MULTI_SELECT}. It lasts for this question only.
            </p>
            <div className="mt-4 rounded-card border border-rule bg-paper p-4">
              <p className="meta">Sample from the quiz</p>
              <p className="mt-2 text-body font-medium text-ink">
                {TUTORIAL_SAMPLE.question}
              </p>
              {/* Where the real screen puts it: above the list, so the demo
                  teaches the position as well as the control. */}
              <div className="mt-3 flex min-h-10 flex-wrap items-center justify-between gap-2">
                {tutorialMultiSelect ? (
                  <>
                    <p className="meta num" aria-live="polite">
                      {tutorialMultiChoices.length} / {MAX_MULTI_SELECT} selected
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={disableTutorialMultiSelect}
                    >
                      Back to one
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="ml-auto"
                    onClick={() => setTutorialMultiSelect(true)}
                  >
                    Hold more than one?
                  </Button>
                )}
              </div>
              <div
                role={tutorialMultiSelect ? "group" : "radiogroup"}
                aria-label="Sample answers"
                className="mt-2 flex flex-col gap-2"
              >
                {TUTORIAL_SAMPLE.options.map((option) => {
                  const isChosen = tutorialMultiChoices.includes(option.id);
                  return (
                    <ChoiceCard
                      key={option.id}
                      title={option.text}
                      mode={tutorialMultiSelect ? "multi" : "single"}
                      selected={isChosen}
                      disabled={
                        tutorialMultiSelect &&
                        !isChosen &&
                        tutorialMultiChoices.length >= MAX_MULTI_SELECT
                      }
                      onSelect={() => toggleTutorialMultiChoice(option.id)}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        ),
      },
      {
        title: "Say how you hold it",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              After you choose an answer, two sliders appear. Both have sensible
              defaults, so you can continue without moving them. These are live
              — drag them.
            </p>
            <div className="mt-4 rounded-card border border-rule bg-paper p-4">
              <AxisSlider
                legend="How sure are you?"
                labels={CERTAINTY_LABELS}
                shortLabels={CERTAINTY_SHORT}
                value={tutorialCertainty}
                onChange={setTutorialCertainty}
              />
              <div className="rule my-6" />
              <AxisSlider
                legend="How many views are acceptable?"
                labels={TOLERANCE_LABELS}
                shortLabels={TOLERANCE_SHORT}
                value={tutorialTolerance}
                onChange={setTutorialTolerance}
                hint={TOLERANCE_DESCRIPTIONS[tutorialTolerance]}
              />
            </div>
          </div>
        ),
      },
      {
        title: "If nothing fits",
        content: (
          <div>
            <p className="text-body leading-relaxed text-ink-soft">
              Three ways to say the question doesn&rsquo;t fit.{" "}
              <strong className="font-medium text-ink">None of the above</strong>{" "}
              is the last row of the answer list; the two cards below it handle
              the question itself rather than the options.
            </p>
            <div className="mt-4 flex flex-col gap-3">
              <div>
                <p className="meta mb-2">In the answer list</p>
                <div role="radiogroup" aria-label="None of the above">
                  <ChoiceCard
                    title="None of the above"
                    selected={tutorialSilence === "none"}
                    quiet={tutorialSilence !== null}
                    onSelect={() => toggleTutorialSilence("none")}
                    className="hover:-translate-y-px motion-reduce:hover:translate-y-0"
                  />
                </div>
              </div>
              <div>
                <p className="meta mb-2">Below the list</p>
                <div
                  role="radiogroup"
                  aria-label="Question relevance"
                  className="flex flex-col gap-2"
                >
                  <SilenceCard
                    title={SILENCE_COPY.apathetic.title}
                    description={SILENCE_COPY.apathetic.description}
                    selected={tutorialSilence === "apathetic"}
                    tone="apathetic"
                    quiet={tutorialSilence !== null}
                    onSelect={() => toggleTutorialSilence("apathetic")}
                  />
                  <SilenceCard
                    title={SILENCE_COPY.hostile.title}
                    description={SILENCE_COPY.hostile.description}
                    selected={tutorialSilence === "hostile"}
                    tone="hostile"
                    quiet={tutorialSilence !== null}
                    onSelect={() => toggleTutorialSilence("hostile")}
                  />
                </div>
              </div>
            </div>
          </div>
        ),
      },
    ];

    const totalSteps = steps.length;
    const isLastStep = tutorialStep === totalSteps - 1;
    const canStart = !isLoading && !error && questions.length > 0;
    
    return (
      <div className="min-h-screen bg-paper flex flex-col font-sans text-ink">
        <PageHeader
          showRestart={false}
          onLogoClick={() => requestLeaveResults('/')}
          onTitleClick={() => requestLeaveResults('/')}
          onBackClick={() => requestLeaveResults('/')}
          onRestartClick={() => setShowRestartModal(true)}
        />
        {modals}
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-[56rem] flex-grow flex-col px-4 py-6 md:px-8 md:py-10 animate-fade-in"
        >
          <div className="rounded-card border border-rule bg-paper-raised px-4 py-6 sm:px-8 sm:py-8">
            <Heading level={1} size="heading" className="text-ink">
              How to take the quiz
            </Heading>
            <p className="mt-3 max-w-[60ch] text-body leading-relaxed text-ink-soft">
              TheoCompass measures not just <em className="not-italic font-semibold">what</em> you believe, but{" "}
              <em className="not-italic font-semibold">how</em> you hold it.
            </p>
            
            {/* Progress, not navigation: the walkthrough is short enough to
                step through, and jumping past the demo would defeat it. */}
            <div
              className="mt-5 flex items-center gap-1.5"
              aria-hidden="true"
            >
              {Array.from({ length: totalSteps }).map((_, i) => (
                <span
                  key={i}
                  className={`h-[3px] transition-all ${
                    i === tutorialStep ? "w-6 bg-accent" : "w-3 bg-rule-strong"
                  }`}
                />
              ))}
            </div>
            
            <div
              key={tutorialStep}
              className="mt-4 min-h-40 animate-fade-in-up rounded-card border border-rule bg-paper p-4"
            >
              <div className="mb-3 flex items-center gap-2">
                <span className="num flex h-6 min-w-6 items-center justify-center rounded-card bg-accent px-1 text-meta font-semibold text-white">
                  {tutorialStep + 1}
                </span>
                <h2 className="text-body font-medium text-ink">
                  {steps[tutorialStep].title}
                </h2>
              </div>
              {steps[tutorialStep].content}
            </div>

            <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              {tutorialStep > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={ChevronLeft}
                  className="justify-self-start"
                  onClick={() => goToTutorialStep(tutorialStep - 1)}
                >
                  Back
                </Button>
              ) : (
                <span aria-hidden="true" />
              )}
              <span className="meta num justify-self-center">
                Step {tutorialStep + 1} of {totalSteps}
              </span>
              {!isLastStep ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={ArrowRight}
                  iconPosition="end"
                  className="justify-self-end"
                  onClick={() => goToTutorialStep(tutorialStep + 1)}
                >
                  Next
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  icon={ArrowRight}
                  iconPosition="end"
                  className="justify-self-end"
                  onClick={startQuiz}
                  disabled={!canStart}
                  loading={isLoading}
                >
                  Start quiz
                </Button>
              )}
            </div>

            {/* The only early exit. It confirms in place rather than opening a
                dialog on top of a screen that is already a walkthrough. */}
            {!isLastStep && (
              <div className="mt-3">
                {showSkipConfirm ? (
                  <div className="rounded-card border border-rule bg-paper p-3">
                    <p className="text-body font-medium text-ink">
                      Skip the walkthrough and start with the questions?
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowSkipConfirm(false)}
                      >
                        Keep reading
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={startQuiz}
                        disabled={!canStart}
                      >
                        Start quiz
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSkipConfirm(true)}
                  >
                    Skip tutorial
                  </Button>
                )}
              </div>
            )}

            {error && (
              <div className="mt-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-card border border-punch-300 bg-punch-soft p-4 text-body text-punch-ink">
                <span className="min-w-0 flex-1">{error}</span>
                <Button
                  variant="ghost"
                  tone="danger"
                  size="sm"
                  onClick={() => startInstructions(selectedMode!)}
                >
                  Try Again
                </Button>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ==========================================
  // VIEW 4: RESULTS DASHBOARD
  // ==========================================
  if (currentView === 'results') {
    const displayFamilies = selectedMode === "quick" && !showSpecific && familyMatches.length > 0;
    const exportCoordsWithTolerance: Record<string, number> = {
      ...userCoords,
      tolerance: userTolerance,
      certainty: userCertainty,
    };

    /*
     * One condition for two places: the feedback card below the dashboard and
     * the "Give feedback ↓" link in the dashboard's closing bar, so the link
     * can never point at a card that is not there -- a link into nothing is
     * worse than no link. All it asks for is a match to judge and a finished
     * calculation.
     *
     * It is deliberately true on dev/mod "skip to a result" runs: answering a
     * whole quiz first is no way to inspect a card, and the moderator shortcuts
     * are the only other route to a results view. What keeps those runs out of
     * the published figures is `countsAsStatistic` above -- they report no
     * `quiz_complete` and post no `/api/quiz/events` row -- not the absence of
     * the card.
     */
    const feedbackEnabled = results.length > 0 && !isCalculating && !calcError;

    return (
      <div
        className="min-h-screen bg-paper flex flex-col font-sans text-ink relative overflow-x-hidden"
        onClickCapture={guardResultsLink}
      >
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
          timestamp={new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
          questionCount={answeredQuestionCount || questions.length}
          xAxis={xAxis}
          yAxis={yAxis}
        />

        <ExportLabelsCard
          userLabels={userLabels}
          selectedMode={selectedMode}
          questionCount={answeredQuestionCount || questions.length}
          onRef={(el: HTMLDivElement | null) => { exportLabelsRef.current = el; }}
        />

        <ExportFingerprintCard
          userCoords={userCoords}
          userTolerance={userTolerance}
          userCertainty={userCertainty}
          selectedMode={selectedMode}
          questionCount={answeredQuestionCount || questions.length}
          onRef={(el: HTMLDivElement | null) => { exportFingerprintRef.current = el; }}
        />

        <PageHeader
          showRestart={true}
          onLogoClick={() => requestLeaveResults('/')}
          onTitleClick={() => requestLeaveResults('/')}
          onBackClick={() => requestLeaveResults('/')}
          onRestartClick={() => setShowRestartModal(true)}
        />
        {modals}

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
          onRetryResults={() => void runCalculation(userAnswers)}
          onBackToQuiz={() => setCurrentView("quiz")}
          showSpecific={showSpecific}
          compareDenomId={compareDenomId}
          expandedAxis={expandedAxis}
          collapsedCategories={collapsedCategories}
          allCoordinates={allCoordinates}
          isExporting={isExporting}
          isExportingLabels={isExportingLabels}
          isExportingFingerprint={isExportingFingerprint}
          activeOnly={activeOnly}
          onSetActiveOnly={setActiveOnly}
          onSetShowSpecific={setShowSpecific}
          onSetCompareDenomId={setCompareDenomId}
          onSetExpandedAxis={setExpandedAxis}
          onSetCollapsedCategories={setCollapsedCategories}
          xAxis={xAxis}
          yAxis={yAxis}
          onSetXAxis={setXAxis}
          onSetYAxis={setYAxis}
          onDownloadImage={handleDownloadImage}
          onDownloadLabels={handleDownloadLabels}
          onDownloadFingerprint={handleDownloadFingerprint}
          onRetake={() => setShowRestartModal(true)}
        />

        {/* Task 0.9: the feedback card sits below the dashboard, outside its
            <main>, so the page keeps exactly one main landmark. Dev/mod "skip
            to a result" runs show it too -- a moderator needs the form itself
            to check the UI -- and only a view still calculating, one whose
            calculation failed, or one with no match to judge hides it: there
            is nothing to rate. */}
        <PostQuizFeedback
          mode={selectedMode ?? "quick"}
          familyMatches={feedbackFamilies}
          results={feedbackResults}
          topMatchId={results[0]?.id ?? null}
          topMatchName={results[0]?.name ?? null}
          answeredCount={answeredQuestionCount || questions.length}
          enabled={feedbackEnabled}
        />

        {/* GLOBAL FOOTER - the same component the landing page renders, so the
            verse, the link row and the project line are one definition. The
            links stay in-tab (`Link`, not an absolute URL) so the leave dialog
            still owns the exit from a result. */}
        <SiteFooter />
      </div>
    );
  }


  // ==========================================
  // VIEW 3: THE ACTUAL QUIZ
  // ==========================================
  if (!currentQuestion) return <div className="p-10 text-center">Error: No question data found.</div>;

  return (
    <div className="min-h-screen bg-paper flex flex-col font-sans text-ink">
      <PageHeader
        showRestart={true}
        onLogoClick={() => requestLeaveResults('/')}
        onTitleClick={() => requestLeaveResults('/')}
        onBackClick={() => requestLeaveResults('/')}
        onRestartClick={() => setShowRestartModal(true)}
      />
      
      {modals}

      {showSaveToast && (
        <div className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 pointer-events-none">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-card border border-rule-strong bg-paper-raised px-3 py-1.5 text-meta font-medium text-ink animate-scale-in-out"
          >
            <svg className="h-3.5 w-3.5 text-sage" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Progress saved
          </div>
        </div>
      )}

      <QuizQuestionView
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
        maxSelections={MAX_MULTI_SELECT}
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
        onSetCertainty={setCertainty}
        onSetTolerance={setTolerance}
        onNext={handleNext}
        onBack={handleBack}
        onDismissCategoryTransition={() => setShowCategoryTransition(false)}
      />
    </div>
  );
}