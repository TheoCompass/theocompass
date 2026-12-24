import { AXIS_KEYS, scoringVector, validateScoring } from "../../shared/rules/index.js";
import { json, readJsonObject, type AdminEnv } from "./admin-editor-io";
import {
  axisValues,
  hiddenUpsert,
  loadHiddenDimensions,
  loadOptions,
  loadQuestion,
  scoringUpsert,
} from "./admin-questions-store";
import type { AxisScores, RuleFinding } from "./admin-questions-types";
function axesObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
export async function handleSaveOptionScoring(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  questionId: string,
  answerId: string,
): Promise<Response> {
  const question = await loadQuestion(env.DB, questionId);
  if (question === null) {
    return json({ ok: false, error: `Question ${questionId} was not found.` }, 404, headers);
  }
  const option = await env.DB
    .prepare("SELECT id FROM answer_options WHERE id = ? AND question_id = ?")
    .bind(answerId, questionId)
    .first<{ id: string }>();
  if (option === null || option === undefined) {
    return json(
      { ok: false, error: `Option ${answerId} was not found on question ${questionId}.` },
      404,
      headers,
    );
  }
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const axes = axesObject(body.axes);
  const parsed = validateScoring({ answer_id: answerId, axes }, { mode: "answer" });
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }
  await scoringUpsert(env.DB, answerId, axisValues(axes as Record<string, unknown>)).run();
  const stored = await env.DB
    .prepare(`SELECT answer_id, ${AXIS_KEYS.join(", ")} FROM answer_scoring WHERE answer_id = ?`)
    .bind(answerId)
    .first<Record<string, unknown>>();
  return json(
    {
      ok: true,
      record: {
        answer_id: answerId,
        question_id: questionId,
        scoring: stored === null || stored === undefined ? null : scoringVector(stored),
      },
      errors: [],
      warnings: parsed.warnings,
    },
    200,
    headers,
  );
}
export async function handleSaveQuestionMatrix(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  questionId: string,
): Promise<Response> {
  const question = await loadQuestion(env.DB, questionId);
  if (question === null) {
    return json({ ok: false, error: `Question ${questionId} was not found.` }, 404, headers);
  }
  const existing = await loadOptions(env.DB, questionId);
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const raw = body.options;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return json(
      {
        ok: false,
        errors: [
          {
            row: 1,
            column: "options",
            rule: "scoring_matrix_shape",
            message: "options must be an object keyed by answer id",
          },
        ],
        warnings: [],
      },
      422,
      headers,
    );
  }
  const submitted = raw as Record<string, unknown>;
  const known = new Set(existing.map((option) => option.id));
  const errors: RuleFinding[] = [];
  const warnings: RuleFinding[] = [];
  const values = new Map<string, AxisScores>();
  existing.forEach((option, index) => {
    const row = index + 1;
    if (!Object.prototype.hasOwnProperty.call(submitted, option.id)) {
      errors.push({
        row,
        column: option.id,
        rule: "scoring_option_missing",
        message: `option ${option.id} is missing from the submitted matrix`,
      });
      return;
    }
    const axes = submitted[option.id];
    const parsed = validateScoring(
      { answer_id: option.id, axes: axes as Record<string, unknown> },
      { mode: "answer", row },
    );
    errors.push(...(parsed.errors as RuleFinding[]));
    warnings.push(...(parsed.warnings as RuleFinding[]));
    if (parsed.ok) {
      values.set(option.id, axisValues(axes as Record<string, unknown>));
    }
  });
  for (const key of Object.keys(submitted)) {
    if (known.has(key)) continue;
    errors.push({
      row: existing.length + 1,
      column: key,
      rule: "scoring_option_unknown",
      message: `option ${key} is not an option of question ${questionId}`,
    });
  }
  if (errors.length > 0) {
    return json({ ok: false, errors, warnings }, 422, headers);
  }
  await env.DB.batch(
    existing.map((option) =>
      scoringUpsert(env.DB, option.id, values.get(option.id) as AxisScores),
    ),
  );
  const stored = await loadOptions(env.DB, questionId);
  return json(
    {
      ok: true,
      record: {
        question_id: questionId,
        options: stored.map((option) => ({
          answer_id: option.id,
          answer_text: option.answer_text,
          scoring: option.scoring,
        })),
      },
      errors: [],
      warnings,
    },
    200,
    headers,
  );
}
export async function handleSaveHiddenDimensions(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  questionId: string,
): Promise<Response> {
  const question = await loadQuestion(env.DB, questionId);
  if (question === null) {
    return json({ ok: false, error: `Question ${questionId} was not found.` }, 404, headers);
  }
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const axes = axesObject(body.axes);
  const parsed = validateScoring({ question_id: questionId, axes }, { mode: "hidden" });
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }
  await hiddenUpsert(env.DB, questionId, axisValues(axes as Record<string, unknown>)).run();
  const hidden = await loadHiddenDimensions(env.DB, questionId);
  return json(
    {
      ok: true,
      record: { question_id: questionId, hidden_dimensions: hidden },
      errors: [],
      warnings: parsed.warnings,
    },
    200,
    headers,
  );
}
