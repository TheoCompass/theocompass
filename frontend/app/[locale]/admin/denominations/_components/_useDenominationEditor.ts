"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import { validateDenomination } from "../../../../../../shared/rules/index.js";
import {
  RuleErrors,
  saveDenomination,
  type AnswerView,
  type DenominationDetail,
  type DenominationError,
  type ValidationSummary,
} from "../_api";
import {
  UNSAVED_CHANGES_MESSAGE,
  useUnsavedChanges,
} from "../../_components/_useUnsavedChanges";
import {
  answerMapFrom,
  categoriesOf,
  draftFieldsFrom,
  filterQuestionList,
  findingFieldId,
  groupByCategory,
  isRecorded,
  modeCountsOf,
  modeQuestionsOf,
  savePayloadOf,
  silenceKindOf,
  snapshotOf,
  type DraftFields,
  type Mode,
} from "./_denominationEditorModel";
export function useDenominationEditor({
  detail,
  code,
  onLock,
}: {
  detail: DenominationDetail["data"];
  code: string;
  onLock: () => void;
}) {
  const [fields, setFields] = useState<DraftFields>(() => draftFieldsFrom(detail));
  const [answers, setAnswers] = useState<Record<string, AnswerView>>(() =>
    answerMapFrom(detail.answers),
  );
  const [mode, setMode] = useState<Mode>("all");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [onlyUnanswered, setOnlyUnanswered] = useState(false);
  const [serverErrors, setServerErrors] = useState<DenominationError[]>([]);
  const [serverValidation, setServerValidation] = useState<ValidationSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [sourcesFor, setSourcesFor] = useState<string | null>(null);
  const [sourcesDirty, setSourcesDirty] = useState(false);
  const [dialogSourcesDirty, setDialogSourcesDirty] = useState(false);
  const pendingFocusRef = useRef<string | null>(null);
  const [focusAttempt, setFocusAttempt] = useState(0);
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshotOf(fields, answers));
  const dirty = snapshotOf(fields, answers) !== savedSnapshot || sourcesDirty;
  useUnsavedChanges(dirty || dialogSourcesDirty);
  function openSources(questionId: string) {
    setDialogSourcesDirty(false);
    setSourcesFor(questionId);
  }
  function closeSourcesDialog() {
    if (dialogSourcesDirty && !window.confirm(UNSAVED_CHANGES_MESSAGE)) return;
    setSourcesFor(null);
  }
  const context = useMemo(
    () => ({
      questions: detail.questions.map((question) => ({ id: question.id })),
      optionsByQuestion: new Map(
        detail.questions.map((question) => [
          question.id,
          question.options.map((option) => option.answer_text),
        ]),
      ),
      families: new Set(detail.families),
    }),
    [detail],
  );
  const answeredCount = useMemo(
    () => Object.values(answers).filter(isRecorded).length,
    [answers],
  );
  const silenceCount = useMemo(
    () => Object.values(answers).filter((answer) => silenceKindOf(answer) !== null).length,
    [answers],
  );
  const validation = useMemo(
    () =>
      validateDenomination(
        {
          id: detail.denomination.id,
          name: fields.name,
          family: fields.family,
          is_active: fields.is_active,
          description: fields.description,
          answers: Object.values(answers).map((answer) => ({
            question_id: answer.question_id,
            answer_text: answer.answer_text,
            certainty: answer.certainty,
            tolerance: answer.tolerance,
          })),
        },
        context,
      ),
    [answers, context, detail.denomination.id, fields],
  );
  const modeQuestions = useMemo(
    () => modeQuestionsOf(detail.questions, mode),
    [detail.questions, mode],
  );
  const modeCounts = useMemo(() => modeCountsOf(detail.questions), [detail.questions]);
  const categories = useMemo(() => categoriesOf(detail.questions), [detail.questions]);
  const filteredQuestions = useMemo(
    () => filterQuestionList(modeQuestions, answers, category, onlyUnanswered, search),
    [answers, category, modeQuestions, onlyUnanswered, search],
  );
  const questionGroups = useMemo(() => groupByCategory(filteredQuestions), [filteredQuestions]);
  const errors = serverErrors.length > 0 ? serverErrors : validation.errors;
  const panelOk = errors.length === 0;
  useEffect(() => {
    const id = pendingFocusRef.current;
    if (id === null) return;
    const target = document.getElementById(id);
    if (target === null) return;
    pendingFocusRef.current = null;
    const group = target.closest("details");
    if (group !== null) group.open = true;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }, [focusAttempt]);
  function focusFinding(finding: DenominationError) {
    const id = findingFieldId(finding.column);
    if (id === null) return;
    const target = document.getElementById(id);
    if (target !== null) {
      const group = target.closest("details");
      if (group !== null) group.open = true;
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
      return;
    }
    pendingFocusRef.current = id;
    setSearch("");
    setCategory("all");
    setOnlyUnanswered(false);
    setMode("all");
    setFocusAttempt((current) => current + 1);
  }
  function updateFields(patch: Partial<DraftFields>) {
    setServerErrors([]);
    setFields((current) => ({ ...current, ...patch }));
  }
  function setAnswer(questionId: string, patch: Partial<AnswerView>) {
    setServerErrors([]);
    setAnswers((current) => {
      const existing = current[questionId] ?? {
        question_id: questionId,
        answer_text: "",
        certainty: "",
        tolerance: "",
      };
      const next: AnswerView = { ...existing, ...patch, question_id: questionId };
      if (
        next.answer_text.trim() === "" &&
        next.certainty.trim() === "" &&
        next.tolerance.trim() === ""
      ) {
        const rest = { ...current };
        delete rest[questionId];
        return rest;
      }
      return { ...current, [questionId]: next };
    });
  }
  async function save() {
    setSaving(true);
    setError(null);
    setServerErrors([]);
    try {
      const saved = await saveDenomination(
        code,
        detail.denomination.id,
        "PATCH",
        savePayloadOf(fields, answers),
      );
      const next = answerMapFrom(saved.answers);
      setAnswers(next);
      setSavedSnapshot(snapshotOf(fields, next));
      setServerValidation(saved.validation);
      setSavedAt(new Date().toISOString());
    } catch (caught) {
      if (caught instanceof RuleErrors) {
        setServerErrors(caught.errors);
      } else {
        const message = caught instanceof Error ? caught.message : "The save failed.";
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLock();
        }
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }
  return {
    fields,
    answers,
    mode,
    setMode,
    search,
    setSearch,
    category,
    setCategory,
    onlyUnanswered,
    setOnlyUnanswered,
    saving,
    error,
    savedAt,
    serverValidation,
    sourcesFor,
    setSourcesDirty,
    dialogSourcesDirty,
    setDialogSourcesDirty,
    dirty,
    panelOk,
    errors,
    answeredCount,
    silenceCount,
    modeCounts,
    categories,
    filteredQuestions,
    modeQuestions,
    questionGroups,
    openSources,
    closeSourcesDialog,
    updateFields,
    setAnswer,
    save,
    focusFinding,
  };
}
