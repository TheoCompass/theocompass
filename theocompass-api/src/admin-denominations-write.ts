import { isActive } from "../../shared/rules/labels.js";
import { chunk, numberOrNull, placeholders, sourceRefInsert, textOrNull } from "./admin-editor-io";
import { selectionInsert } from "./selected-options";
import type {
  DenominationRecord,
  DenominationRow,
  ReferenceData,
  ResolvedAnswer,
} from "./admin-denominations-types";
const ANSWER_PARAMS = 4;
const MAX_PARAMS = 90;
const UPSERT_COLUMNS = [
  "id",
  "name",
  "family",
  "founded_year",
  "region_origin",
  "description",
  "is_active",
  "est_members_global",
];
function activeFlag(value: unknown, fallback: boolean): boolean {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "boolean") return value;
  return isActive(value);
}
export function buildDenominationRecord(
  body: Record<string, unknown>,
  current: DenominationRow | null,
  id: string,
  answers: ResolvedAnswer[],
): DenominationRecord {
  return {
    id,
    name: textOrNull(body.name) ?? current?.name ?? "",
    family: textOrNull(body.family) ?? current?.family ?? "",
    is_active: activeFlag(body.is_active, current ? isActive(current.is_active) : true),
    founded_year:
      body.founded_year === undefined ? current?.founded_year ?? null : textOrNull(body.founded_year),
    region_origin:
      body.region_origin === undefined
        ? current?.region_origin ?? null
        : textOrNull(body.region_origin),
    description:
      body.description === undefined ? current?.description ?? null : textOrNull(body.description),
    est_members_global:
      body.est_members_global === undefined
        ? current?.est_members_global ?? null
        : numberOrNull(body.est_members_global),
    answers,
  };
}
export function buildDenominationStatements(
  db: D1Database,
  reference: ReferenceData,
  record: DenominationRecord,
  sources?: Array<Record<string, unknown>>,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  const columns = [...UPSERT_COLUMNS];
  const values: unknown[] = [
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
    columns.push("updated_at");
    values.push(new Date().toISOString());
  }
  statements.push(
    db
      .prepare(
        `INSERT INTO denominations (${columns.join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})
         ON CONFLICT(id) DO UPDATE SET ${columns
           .filter((column) => column !== "id")
           .map((column) => `${column} = excluded.${column}`)
           .join(", ")}`,
      )
      .bind(...values),
  );
  statements.push(
    db.prepare("DELETE FROM denomination_answers WHERE denomination_id = ?").bind(record.id),
  );
  statements.push(
    db.prepare("DELETE FROM denomination_selected_options WHERE denomination_id = ?").bind(record.id),
  );
  const answerRows = record.answers.map((answer) => [
    answer.question_id,
    answer.certainty,
    answer.tolerance,
  ]);
  for (const group of chunk(answerRows, Math.floor(MAX_PARAMS / ANSWER_PARAMS))) {
    statements.push(
      db
        .prepare(
          `INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance)
           VALUES ${placeholders(group.length, ANSWER_PARAMS)}`,
        )
        .bind(...group.flatMap(([questionId, certainty, tolerance]) => [record.id, questionId, certainty, tolerance])),
    );
  }
  for (const answer of record.answers) {
    if (answer.option_ids.length === 0) continue;
    statements.push(
      selectionInsert(
        db,
        reference.hasSelectionIds,
        record.id,
        answer.question_id,
        answer.option_ids,
        reference.optionsByQuestion.get(answer.question_id) ?? [],
      ),
    );
  }
  if (sources !== undefined) {
    statements.push(
      db
        .prepare(
          "DELETE FROM source_refs WHERE table_name = 'denomination_answers' AND substr(row_id, 1, ?) = ?",
        )
        .bind(record.id.length + 1, `${record.id}|`),
    );
    for (const source of sources) statements.push(sourceRefInsert(db, source));
  }
  return statements;
}
export const LIST_QUERY = `SELECT d.id, d.name, d.family, d.description, d.is_active,
        (SELECT COUNT(*) FROM denomination_answers da
          WHERE da.denomination_id = d.id) AS answer_count,
        (SELECT COUNT(*) FROM denomination_answers da
           JOIN questions q ON q.id = da.question_id
          WHERE da.denomination_id = d.id AND q.include_quick = 1) AS quick_answered
   FROM denominations d
  ORDER BY d.id`;
