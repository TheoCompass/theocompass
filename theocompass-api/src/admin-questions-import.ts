import { AXIS_KEYS, validateQuestion, validateScoring } from "../../shared/rules/index.js";
import { json, numberOrNull, readJsonObject, sourceRefInsert, textOrNull, type AdminEnv } from "./admin-editor-io";
import type { SourceDiffEntry } from "./admin-source-diff";
import { collectSourceRefs, loadImportSourceDiff } from "./admin-import-sources";
import { modeValue } from "./admin-questions-record";
import {
  axisValues,
  hiddenUpsert,
  loadCategories,
  loadHiddenDimensions,
  loadOptions,
  loadQuestion,
  nextOptionId,
  payload,
  questionRecord,
  questionUpsert,
  scoringInsert,
  scoringUpsert,
  validationContext,
} from "./admin-questions-store";
import type {
  AxisScores,
  ImportedOption,
  OptionWithScoring,
  QuestionFields,
  QuestionImportDiff,
  QuestionRecord,
  QuestionRow,
  RuleFinding,
} from "./admin-questions-types";
import { optionUsageErrors } from "./admin-questions-usage";
import { hasSelectionIds, loadSelections } from "./selected-options";
interface MergedImportOption {
  id: string;
  answer_text: string;
  theological_label: string;
  description: string | null;
  values: AxisScores | null;
  scoring: AxisScores | null;
}
function readImportOptions(
  raw: unknown,
  errors: RuleFinding[],
): ImportedOption[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return "options must be an array.";
  const submitted: ImportedOption[] = [];
  raw.forEach((entry, index) => {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push({
        row: index + 1,
        column: "options",
        rule: "option_shape",
        message: "each option must be an object",
      });
      return;
    }
    const option = entry as Record<string, unknown>;
    const axes =
      option.axes !== null && typeof option.axes === "object" && !Array.isArray(option.axes)
        ? (option.axes as Record<string, unknown>)
        : null;
    let values: AxisScores | null = null;
    if (axes !== null) {
      const parsed = validateScoring(
        { answer_id: textOrNull(option.id) ?? "(new option)", axes },
        { mode: "answer", row: index + 1 },
      );
      errors.push(...(parsed.errors as RuleFinding[]));
      if (parsed.ok) values = axisValues(axes);
    }
    submitted.push({
      id: textOrNull(option.id) ?? "",
      answer_text: String(option.answer_text ?? "").trim(),
      theological_label: String(option.theological_label ?? "").trim(),
      description: textOrNull(option.description),
      axes,
      values,
    });
  });
  return submitted;
}
function mergeImportOptions(
  submitted: ImportedOption[] | null,
  existing: OptionWithScoring[],
  questionId: string,
): MergedImportOption[] {
  const existingById = new Map(existing.map((option) => [option.id, option]));
  if (submitted === null) {
    return existing.map((option) => ({
      id: option.id,
      answer_text: option.answer_text ?? "",
      theological_label: option.theological_label ?? "",
      description: option.description,
      values: null,
      scoring: option.scoring,
    }));
  }
  const knownOptionIds = existing.map((option) => option.id);
  return submitted.map((option) => {
    const stored = option.id === "" ? undefined : existingById.get(option.id);
    let optionId = stored?.id ?? option.id;
    if (stored === undefined) {
      optionId = nextOptionId(questionId, knownOptionIds);
      knownOptionIds.push(optionId);
    }
    return {
      id: optionId,
      answer_text: option.answer_text,
      theological_label: option.theological_label,
      description: option.description,
      values: option.values,
      scoring: stored?.scoring ?? null,
    };
  });
}
function importRecord(
  body: Record<string, unknown>,
  id: string,
  current: QuestionRow,
  merged: MergedImportOption[],
): QuestionRecord {
  const rawScore = body.priority_score;
  const priority =
    rawScore === undefined
      ? current.priority_score ?? null
      : rawScore === ""
        ? null
        : Number.isFinite(Number(rawScore))
          ? Number(rawScore)
          : String(rawScore);
  const fields: QuestionFields = {
    category_code:
      body.category_code === undefined
        ? current.category_code ?? ""
        : textOrNull(body.category_code) ?? "",
    full_text:
      body.full_text === undefined ? current.full_text ?? "" : String(body.full_text ?? "").trim(),
    priority_score: priority,
    include_quick: modeValue(body.include_quick, current.include_quick ?? null),
    display_order_quick:
      body.display_order_quick === undefined
        ? current.display_order_quick ?? null
        : numberOrNull(body.display_order_quick),
    include_standard: modeValue(body.include_standard, current.include_standard ?? null),
    display_order_standard:
      body.display_order_standard === undefined
        ? current.display_order_standard ?? null
        : numberOrNull(body.display_order_standard),
    include_deep: modeValue(body.include_deep, current.include_deep ?? null),
    display_order_deep:
      body.display_order_deep === undefined
        ? current.display_order_deep ?? null
        : numberOrNull(body.display_order_deep),
  };
  return {
    id,
    ...fields,
    options: merged.map((option) => ({
      id: option.id,
      answer_text: option.answer_text,
      theological_label: option.theological_label,
      description: option.description,
      scoring: option.values ?? option.scoring,
    })),
  };
}
function diffPush(
  diff: QuestionImportDiff[],
  questionId: string,
  field: string,
  before: string | number | null,
  after: string | number | null,
): void {
  if ((before ?? "") === (after ?? "")) return;
  diff.push({ denomination_id: null, question_id: questionId, field, before: before ?? null, after: after ?? null });
}
function buildImportDiff(
  current: QuestionRow,
  record: QuestionRecord,
  submitted: ImportedOption[] | null,
  merged: MergedImportOption[],
  existing: OptionWithScoring[],
  storedHidden: AxisScores | null,
  hiddenValues: AxisScores | null,
  hiddenCleared: boolean,
): QuestionImportDiff[] {
  const diff: QuestionImportDiff[] = [];
  const id = record.id;
  const push = (field: string, before: string | number | null, after: string | number | null) =>
    diffPush(diff, id, field, before, after);
  push("category_code", current.category_code ?? null, record.category_code);
  push("full_text", current.full_text ?? null, record.full_text);
  push("priority_score", current.priority_score ?? null, record.priority_score ?? null);
  const scalar = (value: unknown): string | number | null =>
    typeof value === "string" || typeof value === "number" ? value : null;
  push("include_quick", current.include_quick ?? null, scalar(record.include_quick));
  push("display_order_quick", current.display_order_quick ?? null, record.display_order_quick ?? null);
  push("include_standard", current.include_standard ?? null, scalar(record.include_standard));
  push("display_order_standard", current.display_order_standard ?? null, record.display_order_standard ?? null);
  push("include_deep", current.include_deep ?? null, scalar(record.include_deep));
  push("display_order_deep", current.display_order_deep ?? null, record.display_order_deep ?? null);
  const existingById = new Map(existing.map((option) => [option.id, option]));
  if (submitted !== null) {
    for (const option of merged) {
      const stored = existingById.get(option.id);
      const prefix = `options[${option.id}]`;
      push(`${prefix}.answer_text`, stored?.answer_text ?? null, option.answer_text);
      push(`${prefix}.theological_label`, stored?.theological_label ?? null, option.theological_label);
      push(`${prefix}.description`, stored?.description ?? null, option.description);
      if (option.values !== null) {
        for (const axis of AXIS_KEYS) {
          push(`${prefix}.axes.${axis}`, stored?.scoring?.[axis] ?? null, option.values[axis] ?? null);
        }
      }
    }
    for (const option of existing) {
      if (merged.some((entry) => entry.id === option.id)) continue;
      diff.push({
        denomination_id: null,
        question_id: id,
        field: `options[${option.id}]`,
        before: option.answer_text ?? null,
        after: null,
      });
    }
  }
  if (hiddenValues !== null) {
    for (const axis of AXIS_KEYS) {
      push(`hidden.${axis}`, storedHidden?.[axis] ?? null, hiddenValues[axis] ?? null);
    }
  } else if (hiddenCleared && storedHidden !== null) {
    for (const axis of AXIS_KEYS) {
      push(`hidden.${axis}`, storedHidden[axis] ?? null, null);
    }
  }
  return diff;
}
export async function handleImportQuestion(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const current = await loadQuestion(env.DB, id);
  if (current === null) {
    return json({ ok: false, error: `Question ${id} was not found.` }, 404, headers);
  }
  const [existing, categories, storedHidden] = await Promise.all([
    loadOptions(env.DB, id),
    loadCategories(env.DB),
    loadHiddenDimensions(env.DB, id),
  ]);
  const context = validationContext(categories);
  const errors: RuleFinding[] = [];
  const parsedOptions = readImportOptions(body.options, errors);
  if (typeof parsedOptions === "string") {
    return json({ ok: false, error: parsedOptions }, 400, headers);
  }
  const submitted = body.options === undefined ? null : parsedOptions;
  const merged = mergeImportOptions(submitted, existing, id);
  const record = importRecord(body, id, current, merged);
  const validation = validateQuestion(record, context);
  errors.push(...(validation.errors as RuleFinding[]));
  let hiddenValues: AxisScores | null = null;
  let hiddenWarnings: RuleFinding[] = [];
  if (body.hidden !== undefined) {
    const axes =
      body.hidden !== null && typeof body.hidden === "object" && !Array.isArray(body.hidden)
        ? (body.hidden as Record<string, unknown>)
        : null;
    const parsed = validateScoring({ question_id: id, axes }, { mode: "hidden" });
    errors.push(...(parsed.errors as RuleFinding[]));
    hiddenWarnings = parsed.warnings as RuleFinding[];
    if (parsed.ok) hiddenValues = axisValues(axes as Record<string, unknown>);
  }
  const collected = collectSourceRefs(body.sources);
  if (collected === null) {
    return json({ ok: false, error: "sources must be an array." }, 400, headers);
  }
  const sources = collected.sources;
  errors.push(...(collected.errors as RuleFinding[]));
  const warnings = [...validation.warnings, ...hiddenWarnings];
  if (errors.length > 0) {
    return json({ ok: false, errors, warnings }, 422, headers);
  }
  let sourceDiff: SourceDiffEntry[] = [];
  if (body.sources !== undefined) {
    sourceDiff = await loadImportSourceDiff(
      env.DB,
      `SELECT table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred
         FROM source_refs
        WHERE row_id = ? OR substr(row_id, 1, ?) = ?`,
      [id, id.length + 1, `${id}_`],
      sources,
    );
  }
  const hiddenCleared = body.hidden === null;
  const diff = buildImportDiff(
    current,
    record,
    submitted,
    merged,
    existing,
    storedHidden,
    hiddenValues,
    hiddenCleared,
  );
  if (body.dry_run === true) {
    return json(
      { ok: true, dry_run: true, diff, source_diff: sourceDiff, errors: [], warnings },
      200,
      headers,
    );
  }
  const statements: D1PreparedStatement[] = [questionUpsert(env.DB, record)];
  if (submitted !== null) {
    const removed = existing.filter((option) => !merged.some((entry) => entry.id === option.id));
    if (removed.length > 0) {
      const errorsInUse = await optionUsageErrors(env.DB, id, existing, removed, false);
      if (errorsInUse.length > 0) {
        return json({ ok: false, errors: errorsInUse, warnings }, 422, headers);
      }
      for (const option of removed) {
        statements.push(env.DB.prepare("DELETE FROM answer_scoring WHERE answer_id = ?").bind(option.id));
        statements.push(env.DB.prepare("DELETE FROM answer_options WHERE id = ?").bind(option.id));
      }
    }
    const existingIds = new Set(existing.map((option) => option.id));
    for (const option of merged) {
      if (existingIds.has(option.id)) {
        statements.push(
          env.DB.prepare(
            "UPDATE answer_options SET answer_text = ?, theological_label = ?, description = ? WHERE id = ?",
          ).bind(option.answer_text, option.theological_label, option.description, option.id),
        );
      } else {
        statements.push(
          env.DB.prepare(
            "INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)",
          ).bind(option.id, id, option.answer_text, option.theological_label, option.description),
        );
      }
      if (option.values !== null) {
        statements.push(scoringUpsert(env.DB, option.id, option.values));
      } else if (!existingIds.has(option.id)) {
        statements.push(scoringInsert(env.DB, option.id));
      }
    }
  }
  if (hiddenValues !== null) {
    statements.push(hiddenUpsert(env.DB, id, hiddenValues));
  } else if (hiddenCleared) {
    statements.push(
      env.DB.prepare("DELETE FROM hidden_dimensions WHERE question_id = ?").bind(id),
    );
  }
  if (body.sources !== undefined) {
    statements.push(
      env.DB.prepare("DELETE FROM source_refs WHERE row_id = ? OR substr(row_id, 1, ?) = ?").bind(
        id,
        id.length + 1,
        `${id}_`,
      ),
    );
    for (const source of sources) {
      statements.push(sourceRefInsert(env.DB, source));
    }
  }
  await env.DB.batch(statements);
  const saved = (await loadQuestion(env.DB, id)) as QuestionRow;
  const savedOptions = await loadOptions(env.DB, id);
  const savedValidation = validateQuestion(questionRecord(saved, savedOptions), context);
  return json(
    {
      ok: true,
      dry_run: false,
      diff,
      source_diff: sourceDiff,
      errors: [],
      warnings: [...savedValidation.warnings],
      record: payload(saved, savedOptions, savedValidation),
    },
    200,
    headers,
  );
}
