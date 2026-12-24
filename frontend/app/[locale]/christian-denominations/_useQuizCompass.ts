"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { fetchCoordinateRows, fetchFamilyMeta } from "../../../lib/api";
import type { CoordinateRow } from "../../../lib/api-types";
import {
  buildCoordinateMap,
  buildFamilyMetaMap,
  type FamilyMetaMap,
} from "../../../lib/compass-data";
import { AXIS_LABELS } from "./_constants";
import type { QuizView } from "./_quiz-state";
import type { DenominationMatch } from "./_types";
export function useQuizDocumentTitle(
  currentView: QuizView,
  currentQuestionIndex: number,
  totalQuestions: number
): void {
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
    const observer = new MutationObserver(applyTitle);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    const frame = requestAnimationFrame(applyTitle);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [currentView, currentQuestionIndex, totalQuestions]);
}
export function useQuizLandscape(currentView: QuizView, matchResults: DenominationMatch[]) {
  const [coordinateRows, setCoordinateRows] = useState<CoordinateRow[] | null>(null);
  const [familyMeta, setFamilyMeta] = useState<FamilyMetaMap>({});
  const hasResults = matchResults.length > 0;
  useEffect(() => {
    if (currentView !== "results" || !hasResults) return;
    const controller = new AbortController();
    const loadLandscape = async () => {
      const [rows, families] = await Promise.allSettled([
        fetchCoordinateRows(undefined, { signal: controller.signal }),
        fetchFamilyMeta({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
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
  return { coordinateRows, familyMeta, allCoordinates, results };
}
const subscribeNothing = () => () => {};
export function useQuizMounted(): boolean {
  return useSyncExternalStore(subscribeNothing, () => true, () => false);
}
export function useQuizScrollToTop(currentView: QuizView, currentQuestionIndex: number): void {
  useEffect(() => {
    if (currentView === "quiz") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [currentQuestionIndex, currentView]);
}
