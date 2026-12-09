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

import { AXIS_KEYS, validateDenomination } from "../../shared/rules/index.js";
import { splitMultiSelect } from "../../shared/rules/answers.js";
import { isActive } from "../../shared/rules/labels.js";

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

interface StoredSelection {
  denomination_id: string;
  question_id: string;
  answer_text: string | null;
}

/** One question's answer, reconstructed into the CSV-shaped cell. */
interface AnswerRecord {
  question_id: string;
  parts: string[];
  answer_text: string;
  certainty: string;
  tolerance: string;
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
}

const MAX_LIMIT = 250;
const ANSWER_PARAMS = 4;
const SELECTED_PARAMS = 3;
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
      const values: Record<string, number | null> = {};
      for (const key of AXIS_KEYS) {
        const raw = row[key];
        values[key] = raw === null || raw === undefined ? null : Number(raw);
      }
      scoring.set(String(row.answer_id), values);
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
  denominationId?: string,
): Promise<Map<string, Map<string, AnswerRecord>>> {
  const answerSql =
    "SELECT denomination_id, question_id, certainty, tolerance FROM denomination_answers" +
    (denominationId === undefined ? "" : " WHERE denomination_id = ?");
  const selectionSql =
    "SELECT denomination_id, question_id, answer_text FROM denomination_selected_options" +
    (denominationId === undefined ? "" : " WHERE denomination_id = ?") +
    " ORDER BY rowid";

  const answerStatement = denominationId === undefined
    ? db.prepare(answerSql)
    : db.prepare(answerSql).bind(denominationId);
  const selectionStatement = denominationId === undefined
    ? db.prepare(selectionSql)
    : db.prepare(selectionSql).bind(denominationId);

  const [answerResult, selectionResult] = await db.batch([answerStatement, selectionStatement]);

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
      };
      answers.set(questionId, record);
    }
    return record;
  };

  for (const selection of (selectionResult.results ?? []) as unknown as StoredSelection[]) {
    const record = recordFor(selection.denomination_id, selection.question_id);
    const text = (selection.answer_text ?? "").trim();
    if (text !== "") record.parts.push(text);
  }
  for (const answer of (answerResult.results ?? []) as unknown as StoredAnswer[]) {
    const record = recordFor(answer.denomination_id, answer.question_id);
    record.certainty = answer.certainty ?? "";
    record.tolerance = answer.tolerance ?? "";
  }
  for (const answers of byDenomination.values()) {
    for (const record of answers.values()) {
      record.answer_text = record.parts.join(", ");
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
  const answersByDenomination = await loadAnswerRecords(env.DB);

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

  const answersById = await loadAnswerRecords(env.DB, id);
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
    const stored = (await loadAnswerRecords(env.DB, id)).get(id);
    if (stored !== undefined) {
      for (const record of stored.values()) {
        if (record.answer_text === "") continue;
        pending.set(record.question_id, {
          question_id: record.question_id,
          answer_text: record.answer_text,
          certainty: record.certainty,
          tolerance: record.tolerance,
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
      if (answerText === "") {
        pending.delete(questionId);
        continue;
      }
      pending.set(questionId, {
        question_id: questionId,
        answer_text: answerText,
        certainty: textOrNull(answer.certainty) ?? "",
        tolerance: textOrNull(answer.tolerance) ?? "",
      });
    }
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
    answers: [...pending.values()]
      .sort((left, right) => left.question_id.localeCompare(right.question_id))
      .map((answer) => ({
        question_id: answer.question_id,
        answer_text: answer.answer_text,
        certainty: answer.certainty,
        tolerance: answer.tolerance,
      })),
  };

  const validation = validateDenomination(record, context);
  if (validation.errors.length > 0) {
    return json({ ok: false, errors: validation.errors }, 422, headers);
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

  const selectedOptions: Array<[string, string]> = [];
  for (const answer of record.answers) {
    const optionTexts = reference.answerTextsByQuestion.get(answer.question_id) ?? [];
    const parts = splitMultiSelect(answer.answer_text, optionTexts) ?? [answer.answer_text];
    const seen = new Set<string>();
    for (const part of parts) {
      if (part === "" || seen.has(part)) continue;
      seen.add(part);
      selectedOptions.push([answer.question_id, part]);
    }
  }
  for (const group of chunk(selectedOptions, Math.floor(MAX_PARAMS / SELECTED_PARAMS))) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text)
         VALUES ${placeholders(group.length, SELECTED_PARAMS)}`,
      ).bind(...group.flatMap(([questionId, answerText]) => [id, questionId, answerText])),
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
  const savedAnswers = answersForValidation((await loadAnswerRecords(env.DB, id)).get(id));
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
