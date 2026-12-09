/**
 * Read-only audit queries for the TheoCompass D1 schema.
 *
 * Every string in {@link SQL} is a single SELECT statement. `lib/d1.js`
 * checks that, then wraps it as `SELECT * FROM (…) LIMIT 1001` before the
 * request is sent. The query strings are constants; nothing from the model is
 * ever interpolated into SQL.
 *
 * The shape functions convert D1's positional rows into the structured JSON
 * each tool returns.
 *
 * @module theocompass-d1-schema/queries
 */

/** Quick-mode marker used by `questions.include_quick` and `denomination_compass_coordinates.mode`. */
export const QUICK_MODE = 'quick';

export const SQL = {
  /**
   * Active denominations with answer coverage.
   *
   * - `answer_count` is every `denomination_answers` row for the denomination.
   * - `quick_questions_total` is the number of `questions.include_quick = 1`.
   * - `quick_questions_missing` counts quick questions with no answer row for
   *   that denomination.
   * - `quick_answered` is the complement.
   * - `flagged` is 1 exactly when a denomination has zero answers to quick
   *   questions (the audit's alert condition).
   */
  auditDenominations: `
SELECT
  d.id AS id,
  d.name AS name,
  d.family AS family,
  COALESCE(a.answer_count, 0) AS answer_count,
  q.total_quick AS quick_questions_total,
  q.total_quick - COALESCE(a.quick_answered, 0) AS quick_questions_missing,
  COALESCE(a.quick_answered, 0) AS quick_answered,
  CASE
    WHEN q.total_quick > 0 AND COALESCE(a.quick_answered, 0) = 0 THEN 1
    ELSE 0
  END AS flagged
FROM denominations d
CROSS JOIN (
  SELECT COUNT(*) AS total_quick FROM questions WHERE include_quick = 1
) q
LEFT JOIN (
  SELECT
    da.denomination_id,
    COUNT(*) AS answer_count,
    SUM(CASE WHEN qq.include_quick = 1 THEN 1 ELSE 0 END) AS quick_answered
  FROM denomination_answers da
  LEFT JOIN questions qq ON qq.id = da.question_id
  GROUP BY da.denomination_id
) a ON a.denomination_id = d.id
WHERE d.is_active = 1
ORDER BY d.id
`.trim(),

  /**
   * Selected-option rows whose `answer_text` is not among the answer options
   * for the same question. Fetches 101 rows so the caller can report whether
   * the audit was truncated at the 100-row cap.
   */
  auditSelectedOptions: `
SELECT
  s.denomination_id AS denomination_id,
  s.question_id AS question_id,
  s.answer_text AS answer_text
FROM denomination_selected_options s
WHERE NOT EXISTS (
  SELECT 1
  FROM answer_options o
  WHERE o.question_id = s.question_id
    AND o.answer_text = s.answer_text
)
ORDER BY s.denomination_id, s.question_id, s.answer_text
LIMIT 101
`.trim(),

  /** Dataset version plus row counts for the seven schema tables. */
  datasetSummary: `
SELECT
  (SELECT value FROM app_meta WHERE key = 'dataset_version') AS dataset_version,
  (SELECT COUNT(*) FROM questions) AS questions,
  (SELECT COUNT(*) FROM answer_options) AS answer_options,
  (SELECT COUNT(*) FROM answer_scoring) AS answer_scoring,
  (SELECT COUNT(*) FROM denominations) AS denominations,
  (SELECT COUNT(*) FROM denomination_answers) AS denomination_answers,
  (SELECT COUNT(*) FROM denomination_selected_options) AS denomination_selected_options,
  (SELECT COUNT(*) FROM denomination_families) AS denomination_families
`.trim(),

  /**
   * Active denominations that have no compass coordinates in quick mode.
   * Uses NOT EXISTS so duplicate coordinate rows cannot hide a denomination.
   */
  staleDenominations: `
SELECT
  d.id AS id,
  d.name AS name,
  d.family AS family
FROM denominations d
WHERE d.is_active = 1
  AND NOT EXISTS (
    SELECT 1
    FROM denomination_compass_coordinates c
    WHERE c.denomination_id = d.id
      AND c.mode = 'quick'
  )
ORDER BY d.id
`.trim(),
};

/** Count a D1 value as an integer, defaulting to 0. */
function asInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}

/** Render a D1 nullable text value as a string. */
function asString(value) {
  return value === null || value === undefined ? '' : String(value);
}

/**
 * Shape the denomination audit rows.
 *
 * @param {Record<string, unknown>[]} rows Rows from {@link SQL.auditDenominations}.
 * @returns {{ active_count: number, flagged_count: number, denominations: object[] }} Structured result.
 */
export function shapeAuditDenominations(rows) {
  const denominations = rows.map((row) => ({
    id: asString(row.id),
    name: asString(row.name),
    family: asString(row.family),
    answer_count: asInteger(row.answer_count),
    quick_questions_total: asInteger(row.quick_questions_total),
    quick_questions_missing: asInteger(row.quick_questions_missing),
    quick_answered: asInteger(row.quick_answered),
    flagged: asInteger(row.flagged) === 1,
  }));

  return {
    active_count: denominations.length,
    flagged_count: denominations.filter((row) => row.flagged).length,
    denominations,
  };
}

/**
 * Shape the selected-option audit rows, enforcing the 100-row presentation cap.
 *
 * The query returns at most 101 rows, so `truncated` is accurate: it is true
 * when the query's limit was reached, meaning more mismatches may exist.
 *
 * @param {Record<string, unknown>[]} rows Rows from {@link SQL.auditSelectedOptions}.
 * @returns {{ count: number, truncated: boolean, rows: object[] }} Structured result.
 */
export function shapeAuditSelectedOptions(rows) {
  const truncated = rows.length > 100;
  const visible = rows.slice(0, 100).map((row) => ({
    denomination_id: asString(row.denomination_id),
    question_id: asString(row.question_id),
    answer_text: asString(row.answer_text),
  }));
  return { count: visible.length, truncated, rows: visible };
}

/**
 * Shape the single dataset-summary row.
 *
 * @param {Record<string, unknown>[]} rows Rows from {@link SQL.datasetSummary}.
 * @returns {{ dataset_version: string, dataset_version_present: boolean, row_counts: Record<string, number> }} Structured result.
 */
export function shapeDatasetSummary(rows) {
  const row = rows[0] ?? {};
  const version = row.dataset_version;
  const present = version !== null && version !== undefined && String(version) !== '';

  return {
    dataset_version: present ? String(version) : '',
    dataset_version_present: present,
    row_counts: {
      questions: asInteger(row.questions),
      answer_options: asInteger(row.answer_options),
      answer_scoring: asInteger(row.answer_scoring),
      denominations: asInteger(row.denominations),
      denomination_answers: asInteger(row.denomination_answers),
      denomination_selected_options: asInteger(row.denomination_selected_options),
      denomination_families: asInteger(row.denomination_families),
    },
  };
}

/**
 * Shape the stale-denomination rows.
 *
 * @param {Record<string, unknown>[]} rows Rows from {@link SQL.staleDenominations}.
 * @returns {{ mode: string, count: number, denominations: object[] }} Structured result.
 */
export function shapeStaleDenominations(rows) {
  const denominations = rows.map((row) => ({
    id: asString(row.id),
    name: asString(row.name),
    family: asString(row.family),
  }));
  return { mode: QUICK_MODE, count: denominations.length, denominations };
}
