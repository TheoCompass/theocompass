// Admin denomination editor — slice 1.
//
// The rules live in shared/rules and are imported here and in the form, so the
// browser's client-side check and this server-side check cannot drift. This
// module owns only D1 I/O: reference data, the list payload and the atomic
// save.
//
// D1 stores an answer twice: `denomination_answers` holds the certainty and
// tolerance labels, `denomination_selected_options` holds one row per chosen
// option text (a multi-select answer is several rows). The API speaks the CSV
// validator's language — one `answer_text` cell per question, options joined
// with ", " — so this module reconstructs that cell on read and splits it again
// on write.

import {
  AXIS_KEYS,
  scoringVector,
  validateDenomination,
  validateSourceRef,
} from "../../shared/rules/index.js";
import { splitMultiSelect } from "../../shared/rules/answers.js";
import { isActive } from "../../shared/rules/labels.js";
import {
  hasSelectionIds,
  idsAnswerText,
  loadSelections,
  rowOptionIds,
  selectionInsert,
  type SelectionRow,
} from "./selected-options";
import {
  buildSourceDiff,
  sourceSnapshot,
  type SourceDiffEntry,
} from "./admin-source-diff";

export interface AdminEnv {
  DB: D1Database;
  ADMIN_CODE?: string;
}

interface QuestionRow {
  id: string;
  category_code: string | null;
  full_text: string | null;
  include_quick: number | null;
  include_standard: number | null;
  include_deep: number | null;
  display_order_quick: number | null;
  display_order_standard: number | null;
  display_order_deep: number | null;
}

interface OptionRow {
  id: string;
  question_id: string;
  answer_text: string | null;
  theological_label: string | null;
  description: string | null;
}

interface DenominationRow {
  id: string;
  name: string | null;
  family: string | null;
  founded_year: string | null;
  region_origin: string | null;
  description: string | null;
  is_active: number | null;
  est_members_global: number | null;
  updated_at?: string | null;
}

interface StoredAnswer {
  denomination_id: string;
  question_id: string;
  certainty: string | null;
  tolerance: string | null;
}

/** One question's answer, reconstructed into the CSV-shaped cell. */
interface AnswerRecord {
  question_id: string;
  parts: string[];
  answer_text: string;
  certainty: string;
  tolerance: string;
  /** Normalized option ids (migration 0010); empty for legacy text rows. */
  option_ids: string[];
}

interface DenominationError {
  row: number;
  column: string;
  rule: string;
  message: string;
}

interface ValidationContext {
  questions: Array<{ id: string }>;
  optionsByQuestion: Map<string, string[]>;
  families: Set<string>;
}

interface ReferenceData {
  questions: QuestionRow[];
  optionsByQuestion: Map<string, OptionRow[]>;
  answerTextsByQuestion: Map<string, string[]>;
  families: Set<string>;
  scoring: Map<string, Record<string, number | null>> | null;
  quickTotal: number;
  standardTotal: number;
  deepTotal: number;
  hasUpdatedAt: boolean;
  hasSelectionIds: boolean;
}

const MAX_LIMIT = 250;
const ANSWER_PARAMS = 4;
const MAX_PARAMS = 90;

const LIST_FILTERS = ["all", "active", "errors", "missing_quick"] as const;
type ListFilter = (typeof LIST_FILTERS)[number];

function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "content-type": "application/json; charset=utf-8" },
  });
}

function isListFilter(value: string | null): value is ListFilter {
  return value !== null && (LIST_FILTERS as readonly string[]).includes(value);
}

async function hasUpdatedAtColumn(db: D1Database): Promise<boolean> {
  try {
    const info = await db.prepare("PRAGMA table_info(denominations)").all<{ name: string }>();
    return (info.results ?? []).some((column) => column.name === "updated_at");
  } catch {
    return false;
  }
}

/**
 * Reference data every validation needs: question ids, each question's answer
 * texts, the family list, and (for the detail payload) option scoring.
 */
async function loadReference(db: D1Database, withScoring: boolean): Promise<ReferenceData> {
  const statements = [
    db.prepare(
      `SELECT id, category_code, full_text, include_quick, include_standard, include_deep,
              display_order_quick, display_order_standard, display_order_deep
         FROM questions
        ORDER BY id`,
    ),
    db.prepare(
      "SELECT id, question_id, answer_text, theological_label, description FROM answer_options ORDER BY question_id, id",
    ),
    db.prepare("SELECT family_name FROM denomination_families ORDER BY family_name"),
    db.prepare(
      `SELECT
         SUM(CASE WHEN include_quick = 1 THEN 1 ELSE 0 END) AS quick_total,
         SUM(CASE WHEN include_standard = 1 THEN 1 ELSE 0 END) AS standard_total,
         SUM(CASE WHEN include_deep = 1 THEN 1 ELSE 0 END) AS deep_total
       FROM questions`,
    ),
  ];
  if (withScoring) {
    statements.push(db.prepare(`SELECT answer_id, ${AXIS_KEYS.join(", ")} FROM answer_scoring`));
  }
  const results = await db.batch(statements);
  const [questionResult, optionResult, familyResult, countResult, scoringResult] = results;

  const questions = (questionResult.results ?? []) as unknown as QuestionRow[];
  const options = (optionResult.results ?? []) as unknown as OptionRow[];

  const optionsByQuestion = new Map<string, OptionRow[]>();
  const answerTextsByQuestion = new Map<string, string[]>();
  for (const option of options) {
    const list = optionsByQuestion.get(option.question_id) ?? [];
    list.push(option);
    optionsByQuestion.set(option.question_id, list);
    if (option.answer_text !== null) {
      const texts = answerTextsByQuestion.get(option.question_id) ?? [];
      texts.push(option.answer_text);
      answerTextsByQuestion.set(option.question_id, texts);
    }
  }

  const families = new Set(
    ((familyResult.results ?? []) as unknown as { family_name: string }[]).map(
      (row) => row.family_name,
    ),
  );

  const counts = (countResult.results?.[0] ?? {}) as Record<string, number | null>;

  let scoring: Map<string, Record<string, number | null>> | null = null;
  if (scoringResult) {
    scoring = new Map();
    for (const row of (scoringResult.results ?? []) as unknown as Record<string, unknown>[]) {
      // D1 answers with lowercase column names (theol_cons_lib, ...) while the
      // rules speak the canonical spelling, so read through the shared
      // case-insensitive projection instead of indexing by canonical key.
      scoring.set(String(row.answer_id), scoringVector(row));
    }
  }

  return {
    questions,
    optionsByQuestion,
    answerTextsByQuestion,
    families,
    scoring,
    quickTotal: Number(counts.quick_total ?? 0),
    standardTotal: Number(counts.standard_total ?? 0),
    deepTotal: Number(counts.deep_total ?? 0),
    hasUpdatedAt: await hasUpdatedAtColumn(db),
    hasSelectionIds: await hasSelectionIds(db),
  };
}

function validationContext(reference: ReferenceData): ValidationContext {
  return {
    questions: reference.questions.map((question) => ({ id: question.id })),
    optionsByQuestion: reference.answerTextsByQuestion,
    families: reference.families,
  };
}

interface ValidationSummary {
  ok: boolean;
  error_count: number;
  first_error: string | null;
}

function summarize(result: { errors: DenominationError[] }): ValidationSummary {
  return {
    ok: result.errors.length === 0,
    error_count: result.errors.length,
    first_error: result.errors[0]?.message ?? null,
  };
}

/**
 * Read answers for every denomination (or one) and rebuild one CSV-shaped cell
 * per question. Selected-option rows are read in insertion order, which is the
 * order the seed and the save handler write them in.
 */
async function loadAnswerRecords(
  db: D1Database,
  reference: ReferenceData,
  denominationId?: string,
): Promise<Map<string, Map<string, AnswerRecord>>> {
  const answerSql =
    "SELECT denomination_id, question_id, certainty, tolerance FROM denomination_answers" +
    (denominationId === undefined ? "" : " WHERE denomination_id = ?");

  const answerStatement = denominationId === undefined
    ? db.prepare(answerSql)
    : db.prepare(answerSql).bind(denominationId);

  const [answerResult, selections] = await Promise.all([
    answerStatement.all<StoredAnswer>(),
    loadSelections(db, reference.hasSelectionIds, denominationId),
  ]);

  const byDenomination = new Map<string, Map<string, AnswerRecord>>();
  const recordFor = (denomination: string, questionId: string): AnswerRecord => {
    let answers = byDenomination.get(denomination);
    if (answers === undefined) {
      answers = new Map();
      byDenomination.set(denomination, answers);
    }
    let record = answers.get(questionId);
    if (record === undefined) {
      record = {
        question_id: questionId,
        parts: [],
        answer_text: "",
        certainty: "",
        tolerance: "",
        option_ids: [],
      };
      answers.set(questionId, record);
    }
    return record;
  };

  for (const selection of selections as SelectionRow[]) {
    const record = recordFor(selection.denomination_id, selection.question_id);
    const text = (selection.answer_text ?? "").trim();
    if (text !== "") record.parts.push(text);
    const options = reference.optionsByQuestion.get(selection.question_id) ?? [];
    for (const optionId of rowOptionIds(selection, options)) {
      if (!record.option_ids.includes(optionId)) record.option_ids.push(optionId);
    }
  }
  for (const answer of (answerResult.results ?? []) as unknown as StoredAnswer[]) {
    const record = recordFor(answer.denomination_id, answer.question_id);
    record.certainty = answer.certainty ?? "";
    record.tolerance = answer.tolerance ?? "";
  }
  for (const answers of byDenomination.values()) {
    for (const record of answers.values()) {
      const options = reference.optionsByQuestion.get(record.question_id) ?? [];
      const display = record.option_ids.length > 0 ? idsAnswerText(record.option_ids, options) : "";
      record.answer_text = display === "" ? record.parts.join(", ") : display;
    }
  }
  return byDenomination;
}

function answersForValidation(answers: Map<string, AnswerRecord> | undefined) {
  if (answers === undefined) return [];
  return [...answers.values()].map((record) => ({
    question_id: record.question_id,
    answer_text: record.answer_text,
    certainty: record.certainty,
    tolerance: record.tolerance,
    option_ids: record.option_ids,
  }));
}

/** GET /api/admin/denominations */
export async function handleGetAdminDenominations(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const rawFilter = url.searchParams.get("filter");
  const filter: ListFilter = isListFilter(rawFilter) ? rawFilter : "all";
  const requestedLimit = Number(url.searchParams.get("limit") ?? MAX_LIMIT);
  const limit =
    Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(Math.floor(requestedLimit), MAX_LIMIT)
      : MAX_LIMIT;
  const requestedOffset = Number(url.searchParams.get("offset") ?? 0);
  const offset =
    Number.isFinite(requestedOffset) && requestedOffset > 0 ? Math.floor(requestedOffset) : 0;

  const reference = await loadReference(env.DB, false);
  const context = validationContext(reference);
  const answersByDenomination = await loadAnswerRecords(env.DB, reference);

  const rowsResult = await env.DB.prepare(
    `SELECT d.id, d.name, d.family, d.description, d.is_active,
            (SELECT COUNT(*) FROM denomination_answers da
              WHERE da.denomination_id = d.id) AS answer_count,
            (SELECT COUNT(*) FROM denomination_answers da
               JOIN questions q ON q.id = da.question_id
              WHERE da.denomination_id = d.id AND q.include_quick = 1) AS quick_answered
       FROM denominations d
      ORDER BY d.id`,
  ).all<Record<string, unknown>>();

  const rows = ((rowsResult.results ?? []) as unknown as Array<
    DenominationRow & { answer_count: number; quick_answered: number }
  >).map((row) => {
    const validation = validateDenomination(
      { ...row, answers: answersForValidation(answersByDenomination.get(row.id)) },
      context,
    );
    return {
      id: row.id,
      name: row.name ?? "",
      family: row.family ?? "",
      is_active: isActive(row.is_active),
      answer_count: Number(row.answer_count ?? 0),
      quick_answered: Number(row.quick_answered ?? 0),
      quick_total: reference.quickTotal,
      validation: summarize(validation),
    };
  });

  const filtered = rows.filter((row) => {
    switch (filter) {
      case "active":
        return row.is_active;
      case "errors":
        return !row.validation.ok;
      case "missing_quick":
        return row.quick_answered < row.quick_total;
      default:
        return true;
    }
  });

  return json(
    {
      ok: true,
      filter,
      limit,
      offset,
      total: filtered.length,
      quick_total: reference.quickTotal,
      data: filtered.slice(offset, offset + limit),
    },
    200,
    headers,
  );
}

function denominationSelect(hasUpdatedAt: boolean): string {
  const extra = hasUpdatedAt ? ", updated_at" : "";
  return `SELECT id, name, family, founded_year, region_origin, description, is_active, est_members_global${extra}
            FROM denominations`;
}

/** GET /api/admin/denominations/:id */
export async function handleGetAdminDenomination(
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const reference = await loadReference(env.DB, true);
  const denominationResult = await env.DB.prepare(
    `${denominationSelect(reference.hasUpdatedAt)} WHERE id = ?`,
  )
    .bind(id)
    .all<DenominationRow>();
  const denomination = (denominationResult.results?.[0] ?? null) as DenominationRow | null;
  if (denomination === null) {
    return json({ ok: false, error: `Denomination ${id} was not found.` }, 404, headers);
  }

  const answersById = await loadAnswerRecords(env.DB, reference, id);
  const answers = answersForValidation(answersById.get(id));
  const validation = validateDenomination(
    { ...denomination, answers },
    validationContext(reference),
  );

  const questions = reference.questions.map((question) => {
    const options = reference.optionsByQuestion.get(question.id) ?? [];
    return {
      id: question.id,
      category_code: question.category_code,
      full_text: question.full_text ?? "",
      modes: {
        quick: question.include_quick === 1,
        standard: question.include_standard === 1,
        deep: question.include_deep === 1,
      },
      display_order: {
        quick: question.display_order_quick,
        standard: question.display_order_standard,
        deep: question.display_order_deep,
      },
      options: options.map((option) => ({
        id: option.id,
        answer_text: option.answer_text ?? "",
        theological_label: option.theological_label,
        description: option.description,
      })),
    };
  });

  return json(
    {
      ok: true,
      data: {
        denomination: {
          ...denomination,
          is_active: isActive(denomination.is_active),
        },
        answers,
        questions,
        families: [...reference.families],
        axis_keys: AXIS_KEYS,
        scoring: reference.scoring === null ? {} : Object.fromEntries(reference.scoring),
        updated_at: reference.hasUpdatedAt ? denomination.updated_at ?? null : null,
        counts: {
          quick: reference.quickTotal,
          standard: reference.standardTotal,
          deep: reference.deepTotal,
          answered: answers.filter((answer) => answer.answer_text !== "").length,
        },
        validation: summarize(validation),
      },
    },
    200,
    headers,
  );
}

interface SaveBody {
  name?: unknown;
  family?: unknown;
  is_active?: unknown;
  founded_year?: unknown;
  region_origin?: unknown;
  description?: unknown;
  est_members_global?: unknown;
  answers?: unknown;
}

/** One answer as the request supplied it, before it is split into rows. */
interface PendingAnswer {
  question_id: string;
  answer_text: string;
  certainty: string;
  tolerance: string;
  /** Client-supplied option ids; empty means "resolve the text". */
  option_ids: string[];
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function activeFlag(value: unknown, fallback: boolean): boolean {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "boolean") return value;
  return isActive(value);
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function placeholders(count: number, width: number): string {
  return Array.from({ length: count }, () =>
    `(${Array.from({ length: width }, () => "?").join(", ")})`,
  ).join(", ");
}

/**
 * POST / PATCH /api/admin/denominations/:id
 *
 * POST replaces the submitted answers. PATCH is a sparse edit: questions it
 * mentions are replaced, questions it does not mention keep their stored row,
 * and an entry with a blank `answer_text` removes that question's answer. The
 * merged record is validated as a whole before anything is written.
 */
export async function handleSaveAdminDenomination(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  let body: SaveBody;
  try {
    body = (await request.json()) as SaveBody;
  } catch {
    return json({ ok: false, error: "The request body must be JSON." }, 400, headers);
  }
  if (body === null || typeof body !== "object") {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }

  const reference = await loadReference(env.DB, false);
  const context = validationContext(reference);

  const currentResult = await env.DB.prepare(
    `${denominationSelect(reference.hasUpdatedAt)} WHERE id = ?`,
  )
    .bind(id)
    .all<DenominationRow>();
  const current = (currentResult.results?.[0] ?? null) as DenominationRow | null;

  const pending = new Map<string, PendingAnswer>();
  // POST replaces the submitted record; PATCH starts from the stored answers so
  // a one-answer edit cannot silently drop the rest.
  if (request.method === "PATCH") {
    const stored = (await loadAnswerRecords(env.DB, reference, id)).get(id);
    if (stored !== undefined) {
      for (const record of stored.values()) {
        // A stored silence row (blank answer with its judgement pair) is part of
        // the record and must survive an unrelated PATCH.
        if (
          record.answer_text === "" &&
          record.option_ids.length === 0 &&
          record.certainty === "" &&
          record.tolerance === ""
        ) continue;
        pending.set(record.question_id, {
          question_id: record.question_id,
          answer_text: record.answer_text,
          certainty: record.certainty,
          tolerance: record.tolerance,
          option_ids: record.option_ids,
        });
      }
    }
  }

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
      for (const entry of (rawIds ?? []) as unknown[]) {
        const optionId = textOrNull(entry);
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

  // Resolve every answer to option ids before validation. A submitted id must
  // belong to its question; a text-only entry is resolved through the shared
  // matcher and is refused when it matches no option.
  const pendingList = [...pending.values()].sort((left, right) =>
    left.question_id.localeCompare(right.question_id),
  );
  const resolvedAnswers: Array<{
    question_id: string;
    answer_text: string;
    certainty: string;
    tolerance: string;
    option_ids: string[];
  }> = [];
  const idErrors: DenominationError[] = [];
  pendingList.forEach((answer, index) => {
    const options = reference.optionsByQuestion.get(answer.question_id) ?? [];
    const byId = new Map(options.map((option) => [option.id, option]));
    let ids = answer.option_ids;
    if (ids.length > 0) {
      const unknown = ids.find((optionId) => !byId.has(optionId));
      if (unknown !== undefined) {
        idErrors.push({
          row: index + 2,
          column: "option_ids",
          rule: "denomination_answer_option_unknown",
          message: `option ${unknown} is not an option of question ${answer.question_id}`,
        });
        return;
      }
    } else {
      ids = rowOptionIds(
        {
          denomination_id: id,
          question_id: answer.question_id,
          answer_text: answer.answer_text,
          answer_option_id: null,
          answer_option_ids: null,
        },
        options,
      );
      // A text-only entry that matches nothing is left to the shared validator,
      // which already owns the "was not found" message for this row. Resolving
      // ids now would move that error shape for no benefit.
    }
    const display = idsAnswerText(ids, options);
    resolvedAnswers.push({
      question_id: answer.question_id,
      answer_text: display === "" ? answer.answer_text : display,
      certainty: answer.certainty,
      tolerance: answer.tolerance,
      option_ids: ids,
    });
  });
  if (idErrors.length > 0) {
    return json({ ok: false, errors: idErrors }, 422, headers);
  }

  const record = {
    id,
    name: textOrNull(body.name) ?? current?.name ?? "",
    family: textOrNull(body.family) ?? current?.family ?? "",
    is_active: activeFlag(body.is_active, current ? isActive(current.is_active) : true),
    founded_year:
      body.founded_year === undefined
        ? current?.founded_year ?? null
        : textOrNull(body.founded_year),
    region_origin:
      body.region_origin === undefined
        ? current?.region_origin ?? null
        : textOrNull(body.region_origin),
    description:
      body.description === undefined
        ? current?.description ?? null
        : textOrNull(body.description),
    est_members_global:
      body.est_members_global === undefined
        ? current?.est_members_global ?? null
        : numberOrNull(body.est_members_global),
    answers: resolvedAnswers,
  };

  const validation = validateDenomination(record, context);
  if (validation.errors.length > 0) {
    return json({ ok: false, errors: validation.errors }, 422, headers);
  }

  // Validation passed, so every remaining text-only answer has an option. The
  // resolver above deliberately skipped them so the shared validator keeps its
  // own error shape; fill the ids in now.
  for (const answer of resolvedAnswers) {
    if (answer.option_ids.length > 0) continue;
    // A validated silence row (blank answer + its judgement pair) has no
    // selection to resolve; the shared validator already accepted its labels.
    if (answer.answer_text === "" && (answer.certainty !== "" || answer.tolerance !== "")) continue;
    const options = reference.optionsByQuestion.get(answer.question_id) ?? [];
    answer.option_ids = rowOptionIds(
      {
        denomination_id: id,
        question_id: answer.question_id,
        answer_text: answer.answer_text,
        answer_option_id: null,
        answer_option_ids: null,
      },
      options,
    );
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

  const statements: D1PreparedStatement[] = [];
  const upsertColumns = [
    "id",
    "name",
    "family",
    "founded_year",
    "region_origin",
    "description",
    "is_active",
    "est_members_global",
  ];
  const upsertValues: unknown[] = [
    record.id,
    record.name,
    record.family,
    record.founded_year,
    record.region_origin,
    record.description,
    record.is_active ? 1 : 0,
    record.est_members_global,
  ];
  if (reference.hasUpdatedAt) {
    upsertColumns.push("updated_at");
    upsertValues.push(new Date().toISOString());
  }
  statements.push(
    env.DB.prepare(
      `INSERT INTO denominations (${upsertColumns.join(", ")})
       VALUES (${upsertColumns.map(() => "?").join(", ")})
       ON CONFLICT(id) DO UPDATE SET ${upsertColumns
         .filter((column) => column !== "id")
         .map((column) => `${column} = excluded.${column}`)
         .join(", ")}`,
    ).bind(...upsertValues),
  );
  statements.push(
    env.DB.prepare("DELETE FROM denomination_answers WHERE denomination_id = ?").bind(id),
  );
  statements.push(
    env.DB.prepare("DELETE FROM denomination_selected_options WHERE denomination_id = ?").bind(id),
  );

  const answerRows = record.answers.map((answer) => [
    answer.question_id,
    answer.certainty,
    answer.tolerance,
  ]);
  for (const group of chunk(answerRows, Math.floor(MAX_PARAMS / ANSWER_PARAMS))) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance)
         VALUES ${placeholders(group.length, ANSWER_PARAMS)}`,
      ).bind(...group.flatMap(([questionId, certainty, tolerance]) => [id, questionId, certainty, tolerance])),
    );
  }

  for (const answer of record.answers) {
    if (answer.option_ids.length === 0) continue;
    statements.push(
      selectionInsert(
        env.DB,
        reference.hasSelectionIds,
        id,
        answer.question_id,
        answer.option_ids,
        reference.optionsByQuestion.get(answer.question_id) ?? [],
      ),
    );
  }

  // One D1 batch = one SQLite transaction: a partial save is impossible.
  await env.DB.batch(statements);

  const savedResult = await env.DB.prepare(
    `${denominationSelect(reference.hasUpdatedAt)} WHERE id = ?`,
  )
    .bind(id)
    .all<DenominationRow>();
  const saved = (savedResult.results?.[0] ?? null) as DenominationRow | null;
  const savedAnswers = answersForValidation((await loadAnswerRecords(env.DB, reference, id)).get(id));
  const savedValidation = validateDenomination(
    { ...(saved ?? record), answers: savedAnswers },
    context,
  );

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

/** One changed field in an import diff. question_id is null for record fields. */
interface ImportDiffEntry {
  denomination_id: string;
  question_id: string | null;
  field: string;
  before: string | number | null;
  after: string | number | null;
}

/**
 * POST /api/admin/denominations/:id/import — the theocompass-draft document.
 *
 * Same record shape as the editor plus optional provenance. dry_run: true
 * returns the diff and the validation result without writing; dry_run: false
 * runs the identical validation and writes the record, both answer tables and
 * the supplied source references in one batch, so an import is all or nothing.
 */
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
  const currentResult = await env.DB.prepare(
    `${denominationSelect(reference.hasUpdatedAt)} WHERE id = ?`,
  )
    .bind(id)
    .all<DenominationRow>();
  const current = (currentResult.results?.[0] ?? null) as DenominationRow | null;
  const currentAnswers = (await loadAnswerRecords(env.DB, reference, id)).get(id);

  const record: {
    id: string;
    name: string;
    family: string;
    is_active: boolean;
    founded_year: string | null;
    region_origin: string | null;
    description: string | null;
    est_members_global: number | null;
    answers: Array<{
      question_id: string;
      answer_text: string;
      certainty: string;
      tolerance: string;
      option_ids: string[];
    }>;
  } = {
    id,
    name: textOrNull(body.name) ?? current?.name ?? "",
    family: textOrNull(body.family) ?? current?.family ?? "",
    is_active: activeFlag(body.is_active, current ? isActive(current.is_active) : true),
    founded_year:
      body.founded_year === undefined
        ? current?.founded_year ?? null
        : textOrNull(body.founded_year),
    region_origin:
      body.region_origin === undefined
        ? current?.region_origin ?? null
        : textOrNull(body.region_origin),
    description:
      body.description === undefined
        ? current?.description ?? null
        : textOrNull(body.description),
    est_members_global:
      body.est_members_global === undefined
        ? current?.est_members_global ?? null
        : numberOrNull(body.est_members_global),
    answers: [],
  };

  const errors: DenominationError[] = [];
  const pending = new Map<string, PendingAnswer>();
  if (body.answers === undefined) {
    for (const stored of currentAnswers?.values() ?? []) {
      if (
        stored.answer_text === "" &&
        stored.option_ids.length === 0 &&
        stored.certainty === "" &&
        stored.tolerance === ""
      ) continue;
      pending.set(stored.question_id, {
        question_id: stored.question_id,
        answer_text: stored.answer_text,
        certainty: stored.certainty,
        tolerance: stored.tolerance,
        option_ids: stored.option_ids,
      });
    }
  } else {
    if (!Array.isArray(body.answers)) {
      return json({ ok: false, error: "answers must be an array." }, 400, headers);
    }
    body.answers.forEach((entry, index) => {
      const row = index + 1;
      if (entry === null || typeof entry !== "object") {
        errors.push({
          row,
          column: "answers",
          rule: "denomination_answer_shape",
          message: "each answer must be an object",
        });
        return;
      }
      const answer = entry as Record<string, unknown>;
      const questionId = textOrNull(answer.question_id);
      if (questionId === null) {
        errors.push({
          row,
          column: "question_id",
          rule: "denomination_answer_question",
          message: "each answer needs a question_id",
        });
        return;
      }
      const rawIds = answer.option_ids;
      if (rawIds !== undefined && !Array.isArray(rawIds)) {
        errors.push({
          row,
          column: "option_ids",
          rule: "denomination_answer_option_unknown",
          message: "option_ids must be an array",
        });
        return;
      }
      const options = reference.optionsByQuestion.get(questionId) ?? [];
      const ids: string[] = [];
      for (const value of (rawIds ?? []) as unknown[]) {
        const optionId = textOrNull(value);
        if (optionId === null) continue;
        if (!options.some((option) => option.id === optionId)) {
          errors.push({
            row,
            column: "option_ids",
            rule: "denomination_answer_option_unknown",
            message: `option ${optionId} is not an option of question ${questionId}`,
          });
          continue;
        }
        if (!ids.includes(optionId)) ids.push(optionId);
      }
      if (ids.length === 0) {
        const legacyText = String(answer.answer_text ?? "").trim();
        const certainty = textOrNull(answer.certainty) ?? "";
        const tolerance = textOrNull(answer.tolerance) ?? "";
        if (legacyText === "" && (certainty !== "" || tolerance !== "")) {
          // A silence row (blank answer with a judgement pair). The shared
          // validator decides whether the pair is one of the two canonical ones.
          pending.set(questionId, {
            question_id: questionId,
            answer_text: "",
            certainty,
            tolerance,
            option_ids: [],
          });
          return;
        }
        const resolved = rowOptionIds(
          {
            denomination_id: id,
            question_id: questionId,
            answer_text: legacyText,
            answer_option_id: null,
            answer_option_ids: null,
          },
          options,
        );
        if (resolved.length === 0) {
          errors.push({
            row,
            column: "answer_text",
            rule: "denomination_answer_option_unknown",
            message: `answer ${JSON.stringify(legacyText)} for ${questionId} matches none of its options; send option_ids instead`,
          });
          return;
        }
        ids.push(...resolved);
      }
      pending.set(questionId, {
        question_id: questionId,
        answer_text: idsAnswerText(ids, options),
        certainty: textOrNull(answer.certainty) ?? "",
        tolerance: textOrNull(answer.tolerance) ?? "",
        option_ids: ids,
      });
    });
  }

  const resolvedAnswers = [...pending.values()]
    .filter(
      (answer) =>
        answer.option_ids.length > 0 ||
        (answer.answer_text === "" && (answer.certainty !== "" || answer.tolerance !== "")),
    )
    .sort((left, right) => left.question_id.localeCompare(right.question_id));
  record.answers = resolvedAnswers;

  const validation = validateDenomination(record, context) as {
    ok: boolean;
    errors: DenominationError[];
    warnings?: DenominationError[];
  };
  const warnings = validation.warnings ?? [];
  errors.push(...validation.errors);

  const sources: Array<Record<string, unknown>> = [];
  if (body.sources !== undefined) {
    if (!Array.isArray(body.sources)) {
      return json({ ok: false, error: "sources must be an array." }, 400, headers);
    }
    body.sources.forEach((entry, index) => {
      const source = (entry ?? {}) as Record<string, unknown>;
      const result = validateSourceRef(source, { row: index + 1 });
      errors.push(...(result.errors as DenominationError[]));
      if (result.ok) sources.push(source);
    });
  }

  if (errors.length > 0) {
    return json({ ok: false, errors, warnings }, 422, headers);
  }

  let sourceDiff: SourceDiffEntry[] = [];
  if (body.sources !== undefined) {
    const storedSources = await env.DB.prepare(
      `SELECT table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred
         FROM source_refs
        WHERE table_name = 'denomination_answers' AND substr(row_id, 1, ?) = ?`,
    )
      .bind(id.length + 1, `${id}|`)
      .all();
    sourceDiff = buildSourceDiff(
      (storedSources.results ?? []).map((row) => sourceSnapshot(row as Record<string, unknown>)),
      sources.map(sourceSnapshot),
    );
  }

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

  const currentAnswerMap = currentAnswers ?? new Map<string, AnswerRecord>();
  const answerKeys = new Set([...currentAnswerMap.keys(), ...resolvedAnswers.map((answer) => answer.question_id)]);
  for (const questionId of [...answerKeys].sort()) {
    const before = currentAnswerMap.get(questionId);
    const after = resolvedAnswers.find((answer) => answer.question_id === questionId);
    pushDiff(questionId, "answer", before?.answer_text ?? null, after?.answer_text ?? null);
    pushDiff(questionId, "certainty", before?.certainty ?? null, after?.certainty ?? null);
    pushDiff(questionId, "tolerance", before?.tolerance ?? null, after?.tolerance ?? null);
  }

  if (body.dry_run === true) {
    return json({ ok: true, dry_run: true, diff, source_diff: sourceDiff, errors: [], warnings }, 200, headers);
  }

  const statements: D1PreparedStatement[] = [];
  const upsertColumns = [
    "id",
    "name",
    "family",
    "founded_year",
    "region_origin",
    "description",
    "is_active",
    "est_members_global",
  ];
  const upsertValues: unknown[] = [
    record.id,
    record.name,
    record.family,
    record.founded_year,
    record.region_origin,
    record.description,
    record.is_active ? 1 : 0,
    record.est_members_global,
  ];
  if (reference.hasUpdatedAt) {
    upsertColumns.push("updated_at");
    upsertValues.push(new Date().toISOString());
  }
  statements.push(
    env.DB.prepare(
      `INSERT INTO denominations (${upsertColumns.join(", ")})
       VALUES (${upsertColumns.map(() => "?").join(", ")})
       ON CONFLICT(id) DO UPDATE SET ${upsertColumns
         .filter((column) => column !== "id")
         .map((column) => `${column} = excluded.${column}`)
         .join(", ")}`,
    ).bind(...upsertValues),
  );
  statements.push(
    env.DB.prepare("DELETE FROM denomination_answers WHERE denomination_id = ?").bind(id),
  );
  statements.push(
    env.DB.prepare("DELETE FROM denomination_selected_options WHERE denomination_id = ?").bind(id),
  );
  for (const group of chunk(
    resolvedAnswers.map((answer) => [answer.question_id, answer.certainty, answer.tolerance]),
    Math.floor(MAX_PARAMS / ANSWER_PARAMS),
  )) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance)
         VALUES ${placeholders(group.length, ANSWER_PARAMS)}`,
      ).bind(...group.flatMap(([questionId, certainty, tolerance]) => [id, questionId, certainty, tolerance])),
    );
  }
  for (const answer of resolvedAnswers) {
    if (answer.option_ids.length === 0) continue;
    statements.push(
      selectionInsert(
        env.DB,
        reference.hasSelectionIds,
        id,
        answer.question_id,
        answer.option_ids,
        reference.optionsByQuestion.get(answer.question_id) ?? [],
      ),
    );
  }

  if (body.sources !== undefined) {
    // An import replaces this denomination's provenance with what it carries.
    statements.push(
      env.DB.prepare(
        "DELETE FROM source_refs WHERE table_name = 'denomination_answers' AND substr(row_id, 1, ?) = ?",
      ).bind(id.length + 1, `${id}|`),
    );
    for (const source of sources) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO source_refs
             (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          String(source.table_name),
          String(source.row_id),
          source.field_name === null || source.field_name === undefined ? null : String(source.field_name),
          String(source.citation_text),
          source.url === null || source.url === undefined ? null : String(source.url),
          source.retrieved_at === null || source.retrieved_at === undefined
            ? null
            : String(source.retrieved_at),
          source.is_inferred === true || source.is_inferred === 1 || source.is_inferred === "1"
            ? 1
            : 0,
        ),
      );
    }
  }

  await env.DB.batch(statements);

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
            resolvedAnswers.map((answer) => [answer.question_id, {
              question_id: answer.question_id,
              parts: [],
              answer_text: answer.answer_text,
              certainty: answer.certainty,
              tolerance: answer.tolerance,
              option_ids: answer.option_ids,
            } as AnswerRecord]),
          ),
        ),
      },
    },
    200,
    headers,
  );
}
