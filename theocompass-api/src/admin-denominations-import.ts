import { validateDenomination } from "../../shared/rules/index.js";
import { isActive } from "../../shared/rules/labels.js";
import { json, textOrNull, type AdminEnv } from "./admin-editor-io";
import type { SourceDiffEntry } from "./admin-source-diff";
import { collectSourceRefs, loadImportSourceDiff } from "./admin-import-sources";
import {
  answersForValidation,
  loadAnswerRecords,
  loadDenomination,
  loadReference,
  validationContext,
} from "./admin-denominations-store";
import { buildDenominationRecord, buildDenominationStatements } from "./admin-denominations-write";
import { resolveLegacyAnswer, seedPending } from "./admin-denominations-save";
import type {
  AnswerRecord,
  DenominationError,
  DenominationRow,
  ImportDiffEntry,
  PendingAnswer,
  ReferenceData,
  ResolvedAnswer,
} from "./admin-denominations-types";
import { idsAnswerText } from "./selected-options";
function parseImportAnswers(
  raw: unknown[],
  id: string,
  reference: ReferenceData,
  errors: DenominationError[],
): Map<string, PendingAnswer> {
  const pending = new Map<string, PendingAnswer>();
  const fail = (row: number, column: string, rule: string, message: string) => {
    errors.push({ row, column, rule, message });
  };
  raw.forEach((entry, index) => {
    const row = index + 1;
    if (entry === null || typeof entry !== "object") {
      fail(row, "answers", "denomination_answer_shape", "each answer must be an object");
      return;
    }
    const answer = entry as Record<string, unknown>;
    const questionId = textOrNull(answer.question_id);
    if (questionId === null) {
      fail(row, "question_id", "denomination_answer_question", "each answer needs a question_id");
      return;
    }
    const rawIds = answer.option_ids;
    if (rawIds !== undefined && !Array.isArray(rawIds)) {
      fail(row, "option_ids", "denomination_answer_option_unknown", "option_ids must be an array");
      return;
    }
    const options = reference.optionsByQuestion.get(questionId) ?? [];
    const ids: string[] = [];
    for (const value of (rawIds ?? []) as unknown[]) {
      const optionId = textOrNull(value);
      if (optionId === null) continue;
      if (!options.some((option) => option.id === optionId)) {
        fail(row, "option_ids", "denomination_answer_option_unknown", `option ${optionId} is not an option of question ${questionId}`);
        continue;
      }
      if (!ids.includes(optionId)) ids.push(optionId);
    }
    const certainty = textOrNull(answer.certainty) ?? "";
    const tolerance = textOrNull(answer.tolerance) ?? "";
    if (ids.length === 0) {
      const legacyText = String(answer.answer_text ?? "").trim();
      if (legacyText === "" && (certainty !== "" || tolerance !== "")) {
        pending.set(questionId, {
          question_id: questionId,
          answer_text: "",
          certainty,
          tolerance,
          option_ids: [],
        });
        return;
      }
      const resolved = resolveLegacyAnswer(id, questionId, legacyText, reference);
      if (resolved.length === 0) {
        fail(row, "answer_text", "denomination_answer_option_unknown", `answer ${JSON.stringify(legacyText)} for ${questionId} matches none of its options; send option_ids instead`);
        return;
      }
      ids.push(...resolved);
    }
    pending.set(questionId, {
      question_id: questionId,
      answer_text: idsAnswerText(ids, options),
      certainty,
      tolerance,
      option_ids: ids,
    });
  });
  return pending;
}
function buildImportDiff(
  id: string,
  current: DenominationRow | null,
  record: {
    name: string;
    family: string;
    description: string | null;
    founded_year: string | null;
    region_origin: string | null;
    est_members_global: number | null;
    is_active: boolean;
  },
  currentAnswers: Map<string, AnswerRecord> | undefined,
  resolvedAnswers: ResolvedAnswer[],
): ImportDiffEntry[] {
  const diff: ImportDiffEntry[] = [];
  const pushDiff = (
    questionId: string | null,
    field: string,
    before: string | number | null,
    after: string | number | null,
  ) => {
    if ((before ?? "") !== (after ?? "")) {
      diff.push({ denomination_id: id, question_id: questionId, field, before: before ?? null, after: after ?? null });
    }
  };
  pushDiff(null, "name", current?.name ?? null, record.name);
  pushDiff(null, "family", current?.family ?? null, record.family);
  pushDiff(null, "description", current?.description ?? null, record.description);
  pushDiff(null, "founded_year", current?.founded_year ?? null, record.founded_year);
  pushDiff(null, "region_origin", current?.region_origin ?? null, record.region_origin);
  pushDiff(null, "est_members_global", current?.est_members_global ?? null, record.est_members_global);
  pushDiff(null, "is_active", current ? (isActive(current.is_active) ? 1 : 0) : null, record.is_active ? 1 : 0);
  const beforeAnswers = currentAnswers ?? new Map<string, AnswerRecord>();
  const answerKeys = new Set([
    ...beforeAnswers.keys(),
    ...resolvedAnswers.map((answer) => answer.question_id),
  ]);
  for (const questionId of [...answerKeys].sort()) {
    const before = beforeAnswers.get(questionId);
    const after = resolvedAnswers.find((answer) => answer.question_id === questionId);
    pushDiff(questionId, "answer", before?.answer_text ?? null, after?.answer_text ?? null);
    pushDiff(questionId, "certainty", before?.certainty ?? null, after?.certainty ?? null);
    pushDiff(questionId, "tolerance", before?.tolerance ?? null, after?.tolerance ?? null);
  }
  return diff;
}
export async function handleImportDenomination(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "The request body must be JSON." }, 400, headers);
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }
  const reference = await loadReference(env.DB, false);
  const context = validationContext(reference);
  const current = await loadDenomination(env.DB, id, reference.hasUpdatedAt);
  const currentAnswers = (await loadAnswerRecords(env.DB, reference, id)).get(id);
  const errors: DenominationError[] = [];
  const pending =
    body.answers === undefined
      ? seedPending(currentAnswers)
      : Array.isArray(body.answers)
        ? parseImportAnswers(body.answers, id, reference, errors)
        : null;
  if (pending === null) {
    return json({ ok: false, error: "answers must be an array." }, 400, headers);
  }
  const resolvedAnswers = [...pending.values()]
    .filter(
      (answer) =>
        answer.option_ids.length > 0 ||
        (answer.answer_text === "" && (answer.certainty !== "" || answer.tolerance !== "")),
    )
    .sort((left, right) => left.question_id.localeCompare(right.question_id));
  const record = buildDenominationRecord(body, current, id, resolvedAnswers);
  const validation = validateDenomination(record, context) as {
    ok: boolean;
    errors: DenominationError[];
    warnings?: DenominationError[];
  };
  const warnings = validation.warnings ?? [];
  errors.push(...validation.errors);
  const collected = collectSourceRefs(body.sources);
  if (collected === null) {
    return json({ ok: false, error: "sources must be an array." }, 400, headers);
  }
  const sources = collected.sources;
  errors.push(...collected.errors);
  if (errors.length > 0) {
    return json({ ok: false, errors, warnings }, 422, headers);
  }
  let sourceDiff: SourceDiffEntry[] = [];
  if (body.sources !== undefined) {
    sourceDiff = await loadImportSourceDiff(
      env.DB,
      `SELECT table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred
         FROM source_refs
        WHERE table_name = 'denomination_answers' AND substr(row_id, 1, ?) = ?`,
      [id.length + 1, `${id}|`],
      sources,
    );
  }
  const diff = buildImportDiff(id, current, record, currentAnswers, resolvedAnswers);
  if (body.dry_run === true) {
    return json({ ok: true, dry_run: true, diff, source_diff: sourceDiff, errors: [], warnings }, 200, headers);
  }
  await env.DB.batch(
    buildDenominationStatements(env.DB, reference, record, body.sources !== undefined ? sources : undefined),
  );
  return json(
    {
      ok: true,
      dry_run: false,
      diff,
      source_diff: sourceDiff,
      errors: [],
      warnings,
      record: {
        ...record,
        answers: answersForValidation(
          new Map(
            resolvedAnswers.map((answer) => [
              answer.question_id,
              {
                question_id: answer.question_id,
                parts: [],
                answer_text: answer.answer_text,
                certainty: answer.certainty,
                tolerance: answer.tolerance,
                option_ids: answer.option_ids,
              } as AnswerRecord,
            ]),
          ),
        ),
      },
    },
    200,
    headers,
  );
}
