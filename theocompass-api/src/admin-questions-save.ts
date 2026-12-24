import { validateQuestion } from "../../shared/rules/index.js";
import { json, readJsonObject, textOrNull, type AdminEnv } from "./admin-editor-io";
import { buildQuestionFields, storedOption } from "./admin-questions-record";
import {
  loadCategories,
  loadOptions,
  loadQuestion,
  nextOptionId,
  nextQuestionId,
  payload,
  questionRecord,
  questionUpsert,
  scoringInsert,
  validationContext,
} from "./admin-questions-store";
import type {
  MergedOption,
  QuestionRecord,
  QuestionRow,
  SubmittedOption,
} from "./admin-questions-types";
import { collectSelectionRewrites, optionUsageErrors } from "./admin-questions-usage";
import { hasSelectionIds, loadSelections } from "./selected-options";
function readSubmittedOptions(value: unknown): SubmittedOption[] | null | string {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return "options must be an array.";
  const options: SubmittedOption[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") {
      return "Each option must be an object.";
    }
    const option = entry as Record<string, unknown>;
    options.push({
      id: textOrNull(option.id) ?? "",
      answer_text: String(option.answer_text ?? "").trim(),
      theological_label: String(option.theological_label ?? "").trim(),
      description: textOrNull(option.description),
    });
  }
  return options;
}
async function saveQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string | null,
): Promise<Response> {
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const parsed = readSubmittedOptions(body.options);
  if (typeof parsed === "string") {
    return json({ ok: false, error: parsed }, 400, headers);
  }
  const submitted: SubmittedOption[] | null = parsed;
  if (id === null && submitted === null) {
    return json({ ok: false, error: "options must be an array." }, 400, headers);
  }
  const categories = await loadCategories(env.DB);
  const context = validationContext(categories);
  const current = id === null ? null : await loadQuestion(env.DB, id);
  if (id !== null && current === null) {
    return json({ ok: false, error: `Question ${id} was not found.` }, 404, headers);
  }
  const existing = id === null ? [] : await loadOptions(env.DB, id as string);
  const existingById = new Map(existing.map((option) => [option.id, option]));
  if (submitted !== null) {
    const seen = new Set<string>();
    for (const option of submitted) {
      if (option.id === "") continue;
      if (seen.has(option.id)) {
        return json({ ok: false, error: "Each option may appear only once." }, 400, headers);
      }
      seen.add(option.id);
    }
  }
  const merged: MergedOption[] =
    submitted === null
      ? existing.map(storedOption)
      : submitted.map((option) => {
          const stored = option.id === "" ? undefined : existingById.get(option.id);
          return {
            id: stored?.id ?? "",
            answer_text: option.answer_text,
            theological_label: option.theological_label,
            description: option.description,
            scoring: stored?.scoring ?? null,
          };
        });
  const fields = buildQuestionFields(body, current);
  const record: QuestionRecord = {
    id: current?.id ?? "",
    ...fields,
    options: merged,
  };
  const validation = validateQuestion(record, context);
  if (validation.errors.length > 0) {
    return json({ ok: false, errors: validation.errors, warnings: validation.warnings }, 422, headers);
  }
  const statements: D1PreparedStatement[] = [];
  const removed =
    submitted === null
      ? []
      : existing.filter((option) => !submitted.some((entry) => entry.id === option.id));
  if (removed.length > 0) {
    const errors = await optionUsageErrors(env.DB, id ?? "", existing, removed, true);
    if (errors.length > 0) {
      return json({ ok: false, errors, warnings: validation.warnings }, 422, headers);
    }
  }
  const questionIds = (
    (await env.DB.prepare("SELECT id FROM questions").all<{ id: string }>()).results ?? []
  ).map((row) => row.id);
  const questionId = id ?? nextQuestionId(String(record.category_code), questionIds);
  statements.push(questionUpsert(env.DB, { id: questionId, ...fields }));
  if (submitted !== null) {
    const renames = new Map<string, string>();
    for (const option of submitted) {
      if (option.id === "") continue;
      const stored = existingById.get(option.id);
      if (stored === undefined) continue;
      const oldText = stored.answer_text ?? "";
      if (oldText !== option.answer_text) {
        if (oldText !== "") renames.set(oldText, option.answer_text);
      } else if (
        (stored.theological_label ?? "") === option.theological_label &&
        (stored.description ?? null) === option.description
      ) {
        continue;
      }
      statements.push(
        env.DB.prepare(
          "UPDATE answer_options SET answer_text = ?, theological_label = ?, description = ? WHERE id = ?",
        ).bind(option.answer_text, option.theological_label, option.description, option.id),
      );
    }
    if (renames.size > 0) {
      const withIds = await hasSelectionIds(env.DB);
      const allSelections = await loadSelections(env.DB, withIds);
      const selections = allSelections.filter((selection) => selection.question_id === id);
      for (const rewrite of collectSelectionRewrites(selections, existing, renames)) {
        statements.push(
          env.DB.prepare(
            "UPDATE denomination_selected_options SET answer_text = ? WHERE question_id = ? AND denomination_id = ? AND answer_text = ?",
          ).bind(rewrite.after, id, rewrite.denom, rewrite.before),
        );
      }
    }
    for (const option of removed) {
      statements.push(
        env.DB.prepare("DELETE FROM answer_scoring WHERE answer_id = ?").bind(option.id),
      );
      statements.push(env.DB.prepare("DELETE FROM answer_options WHERE id = ?").bind(option.id));
    }
    const knownOptionIds = existing.map((option) => option.id);
    for (const option of submitted) {
      if (option.id !== "" && existingById.has(option.id)) continue;
      const optionId = nextOptionId(questionId, knownOptionIds);
      knownOptionIds.push(optionId);
      statements.push(
        env.DB.prepare(
          "INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)",
        ).bind(optionId, questionId, option.answer_text, option.theological_label, option.description),
      );
      statements.push(scoringInsert(env.DB, optionId));
    }
  }
  await env.DB.batch(statements);
  const saved = (await loadQuestion(env.DB, questionId)) as QuestionRow;
  const savedOptions = await loadOptions(env.DB, questionId);
  const savedValidation = validateQuestion(questionRecord(saved, savedOptions), context);
  return json(
    {
      ok: true,
      record: payload(saved, savedOptions, savedValidation),
      errors: [],
      warnings: savedValidation.warnings,
    },
    200,
    headers,
  );
}
export async function handleCreateAdminQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
): Promise<Response> {
  return saveQuestion(request, env, headers, null);
}
export async function handleSaveAdminQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  return saveQuestion(request, env, headers, id);
}
