"use client";
import { useRef, useState } from "react";
import { trackEvent } from "../../../lib/gtag";
import { captureExport } from "../../../lib/export-capture";
import { downloadCanvas } from "../../../lib/export-download";
import { labelText, type Label } from "./TheologicalLabelCloud";
import type { QuizMode } from "./_storage";
import { EXPORT_ERROR_MESSAGE } from "./_quiz-controller-helpers";
import type { DenominationMatch } from "./_types";
export function useQuizExport(
  results: DenominationMatch[],
  selectedMode: QuizMode | null,
  userLabels: Label[]
) {
  const exportRef = useRef<HTMLDivElement>(null);
  const exportLabelsRef = useRef<HTMLDivElement>(null);
  const exportFingerprintRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingLabels, setIsExportingLabels] = useState(false);
  const [isExportingFingerprint, setIsExportingFingerprint] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const handleDownloadFingerprint = async () => {
    const frame = exportFingerprintRef.current;
    if (!frame) {
      setExportError(EXPORT_ERROR_MESSAGE);
      return;
    }
    setIsExportingFingerprint(true);
    setExportError(null);
    try {
      const canvas = await captureExport(frame);
      await downloadCanvas(canvas, "TheoCompass-Fingerprint.png");
      trackEvent("download_fingerprint_image", {
        quiz_mode: selectedMode || "quick",
      });
    } catch (err) {
      console.error("Failed to generate fingerprint image", err);
      setExportError(EXPORT_ERROR_MESSAGE);
    } finally {
      setIsExportingFingerprint(false);
    }
  };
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
      trackEvent("download_results_image", {
        top_match: results[0]?.name || "unknown",
        top_match_score: results[0]?.matchPercentage || 0,
        quiz_mode: selectedMode || "quick",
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
      trackEvent("download_labels_image", {
        quiz_mode: selectedMode || "quick",
        user_labels: userLabels.map(labelText).join(","),
      });
    } catch (err) {
      console.error("Failed to generate labels image", err);
      setExportError(EXPORT_ERROR_MESSAGE);
    } finally {
      setIsExportingLabels(false);
    }
  };
  return {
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
  };
}
