import { validateDenomination } from "../../shared/rules/index.js";
import { isActive } from "../../shared/rules/labels.js";
import { json, textOrNull, type AdminEnv } from "./admin-editor-io";
import {
  answersForValidation,
  loadAnswerRecords,
  loadDenomination,
  loadReference,
  summarize,
  validationContext,
} from "./admin-denominations-store";
import {
  buildDenominationRecord,
  buildDenominationStatements,
} from "./admin-denominations-write";
import type {
  AnswerRecord,
  DenominationError,
  PendingAnswer,
  ReferenceData,
  ResolvedAnswer,
} from "./admin-denominations-types";
import { idsAnswerText, rowOptionIds } from "./selected-options";
const BLANK_LEGACY = {
  answer_option_id: null,
  answer_option_ids: null,
} as const;
export function resolveLegacyAnswer(
  denominatorId: string,
  questionId: string,
  answerText: string,
  reference: ReferenceData,
): string[] {
  const options = reference.optionsByQuestion.get(questionId) ?? [];
  return rowOptionIds(
    { denomination_id: denominatorId, question_id: questionId, answer_text: answerText, ...BLANK_LEGACY },
    options,
  );
}
export function seedPending(stored: Map<string, AnswerRecord> | undefined): Map<string, PendingAnswer> {
  const pending = new Map<string, PendingAnswer>();
  if (stored === undefined) return pending;
  for (const record of stored.values()) {
    if (
      record.answer_text === "" &&
      record.option_ids.length === 0 &&
      record.certainty === "" &&
      record.tolerance === ""
    ) {
      continue;
    }
    pending.set(record.question_id, {
      question_id: record.question_id,
      answer_text: record.answer_text,
      certainty: record.certainty,
      tolerance: record.tolerance,
      option_ids: record.option_ids,
    });
  }
  return pending;
}
function resolvePending(
  id: string,
  pending: Map<string, PendingAnswer>,
  reference: ReferenceData,
): { errors: DenominationError[]; answers: ResolvedAnswer[] } {
  const errors: DenominationError[] = [];
  const answers: ResolvedAnswer[] = [];
  const pendingList = [...pending.values()].sort((left, right) =>
    left.question_id.localeCompare(right.question_id),
  );
  pendingList.forEach((answer, index) => {
    const options = reference.optionsByQuestion.get(answer.question_id) ?? [];
    const byId = new Map(options.map((option) => [option.id, option]));
    let ids = answer.option_ids;
    if (ids.length > 0) {
      const unknown = ids.find((optionId) => !byId.has(optionId));
      if (unknown !== undefined) {
        errors.push({
          row: index + 2,
          column: "option_ids",
          rule: "denomination_answer_option_unknown",
          message: `option ${unknown} is not an option of question ${answer.question_id}`,
        });
        return;
      }
    } else {
      ids = resolveLegacyAnswer(id, answer.question_id, answer.answer_text, reference);
    }
    const display = idsAnswerText(ids, options);
    answers.push({
      question_id: answer.question_id,
      answer_text: display === "" ? answer.answer_text : display,
      certainty: answer.certainty,
      tolerance: answer.tolerance,
      option_ids: ids,
    });
  });
  return { errors, answers };
}
export async function handleSaveAdminDenomination(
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
  if (body === null || typeof body !== "object") {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }
  const reference = await loadReference(env.DB, false);
  const context = validationContext(reference);
  const current = await loadDenomination(env.DB, id, reference.hasUpdatedAt);
  const pending =
    request.method === "PATCH"
      ? seedPending((await loadAnswerRecords(env.DB, reference, id)).get(id))
      : new Map<string, PendingAnswer>();
  if (body.answers !== undefined) {
    if (!Array.isArray(body.answers)) {
      return json({ ok: false, error: "answers must be an array." }, 400, headers);
    }
    for (const entry of body.answers) {
      if (entry === null || typeof entry !== "object") {
        return json({ ok: false, error: "Each answer must be an object." }, 400, headers);
      }
      const answer = entry as Record<string, unknown>;
      const questionId = textOrNull(answer.question_id);
      if (questionId === null) {
        return json({ ok: false, error: "Each answer needs a question_id." }, 400, headers);
      }
      const answerText = String(answer.answer_text ?? "").trim();
      const rawIds = answer.option_ids;
      if (rawIds !== undefined && !Array.isArray(rawIds)) {
        return json({ ok: false, error: "option_ids must be an array." }, 400, headers);
      }
      const optionIds: string[] = [];
      for (const value of (rawIds ?? []) as unknown[]) {
        const optionId = textOrNull(value);
        if (optionId !== null && !optionIds.includes(optionId)) optionIds.push(optionId);
      }
      const certainty = textOrNull(answer.certainty) ?? "";
      const tolerance = textOrNull(answer.tolerance) ?? "";
      if (answerText === "" && optionIds.length === 0 && certainty === "" && tolerance === "") {
        pending.delete(questionId);
        continue;
      }
      pending.set(questionId, {
        question_id: questionId,
        answer_text: answerText,
        certainty,
        tolerance,
        option_ids: optionIds,
      });
    }
  }
  const { errors: idErrors, answers: resolvedAnswers } = resolvePending(id, pending, reference);
  if (idErrors.length > 0) {
    return json({ ok: false, errors: idErrors }, 422, headers);
  }
  const record = buildDenominationRecord(body, current, id, resolvedAnswers);
  const validation = validateDenomination(record, context);
  if (validation.errors.length > 0) {
    return json({ ok: false, errors: validation.errors }, 422, headers);
  }
  for (const answer of resolvedAnswers) {
    if (answer.option_ids.length === 0) {
      if (answer.answer_text === "" && (answer.certainty !== "" || answer.tolerance !== "")) continue;
      const options = reference.optionsByQuestion.get(answer.question_id) ?? [];
      answer.option_ids = resolveLegacyAnswer(id, answer.question_id, answer.answer_text, reference);
      if (answer.option_ids.length === 0) {
        return json(
          {
            ok: false,
            errors: [
              {
                row: 1,
                column: "answer_text",
                rule: "denomination_answer_option_unknown",
                message: `answer ${JSON.stringify(answer.answer_text)} for ${answer.question_id} matches none of its options`,
              },
            ],
          },
          422,
          headers,
        );
      }
      const display = idsAnswerText(answer.option_ids, options);
      if (display !== "") answer.answer_text = display;
    }
  }
  await env.DB.batch(buildDenominationStatements(env.DB, reference, record));
  const saved = await loadDenomination(env.DB, id, reference.hasUpdatedAt);
  const savedAnswers = answersForValidation((await loadAnswerRecords(env.DB, reference, id)).get(id));
  const savedValidation = validateDenomination({ ...(saved ?? record), answers: savedAnswers }, context);
  return json(
    {
      ok: true,
      data: {
        denomination: saved === null ? record : { ...saved, is_active: isActive(saved.is_active) },
        answers: savedAnswers,
        validation: summarize(savedValidation),
      },
    },
    200,
    headers,
  );
}
