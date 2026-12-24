export const QUICK_MODE = 'quick';
export const SQL = {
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
function asInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}
function asString(value) {
  return value === null || value === undefined ? '' : String(value);
}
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
export function shapeAuditSelectedOptions(rows) {
  const truncated = rows.length > 100;
  const visible = rows.slice(0, 100).map((row) => ({
    denomination_id: asString(row.denomination_id),
    question_id: asString(row.question_id),
    answer_text: asString(row.answer_text),
  }));
  return { count: visible.length, truncated, rows: visible };
}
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
export function shapeStaleDenominations(rows) {
  const denominations = rows.map((row) => ({
    id: asString(row.id),
    name: asString(row.name),
    family: asString(row.family),
  }));
  return { mode: QUICK_MODE, count: denominations.length, denominations };
}
