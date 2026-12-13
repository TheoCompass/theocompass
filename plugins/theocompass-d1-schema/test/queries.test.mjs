import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { guardedSelect } from '../lib/d1.js';
import {
  SQL,
  shapeAuditDenominations,
  shapeAuditSelectedOptions,
  shapeDatasetSummary,
  shapeStaleDenominations,
} from '../lib/queries.js';

/**
 * The seed is the repo's canonical D1 fixture, but since migration 0011 owns the
 * table definitions it only contains rows. The test applies the migrations in
 * order first, the same way `test/setup.ts` does for the Worker suite, then the
 * seed. It skips (rather than fails) when this bundle is copied outside the
 * TheoCompass checkout.
 */
const apiPath = fileURLToPath(new URL('../../../theocompass-api/', import.meta.url));
const seedPath = join(apiPath, 'seed.sql');
const migrationsPath = join(apiPath, 'migrations');

const missing = [seedPath, migrationsPath].filter((path) => !existsSync(path));
const skip = missing.length ? missing.join(', ') + ' not present' : false;

/** @type {DatabaseSync | undefined} */
let db;
if (!skip) {
  db = new DatabaseSync(':memory:');
  const migrations = readdirSync(migrationsPath)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const name of migrations) {
    db.exec(readFileSync(join(migrationsPath, name), 'utf8'));
  }
  db.exec(readFileSync(seedPath, 'utf8'));
}

/** Run one SQL constant through the exact guard the HTTP client uses. */
function query(innerSql) {
  const statement = db.prepare(guardedSelect(innerSql));
  return statement.all();
}

test('every query is a single guarded SELECT', () => {
  for (const [key, sql] of Object.entries(SQL)) {
    assert.match(sql.trim(), /^(SELECT|WITH)\b/i, key + ' must start with SELECT/WITH');
    const guarded = guardedSelect(sql);
    assert.match(guarded, /^SELECT \* FROM \(/);
    assert.match(guarded, /\) LIMIT 1001$/);
  }
});

test('dataset summary returns the dataset version and all seven row counts', { skip }, () => {
  const rows = query(SQL.datasetSummary);
  assert.equal(rows.length, 1);

  const expectedVersion = db
    .prepare("SELECT value FROM app_meta WHERE key = 'dataset_version'")
    .get().value;
  const tables = [
    'questions',
    'answer_options',
    'answer_scoring',
    'denominations',
    'denomination_answers',
    'denomination_selected_options',
    'denomination_families',
  ];

  const shaped = shapeDatasetSummary(rows);
  assert.equal(shaped.dataset_version, expectedVersion);
  assert.equal(shaped.dataset_version_present, true);
  for (const table of tables) {
    const expected = db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
    assert.equal(shaped.row_counts[table], expected, table + ' row count');
  }
});

test('denomination audit covers every active denomination', { skip }, () => {
  const rows = query(SQL.auditDenominations);
  const expectedActive = db
    .prepare('SELECT COUNT(*) AS n FROM denominations WHERE is_active = 1')
    .get().n;
  assert.equal(rows.length, expectedActive);

  const shaped = shapeAuditDenominations(rows);
  assert.equal(shaped.active_count, expectedActive);
  assert.equal(shaped.flagged_count, shaped.denominations.filter((row) => row.flagged).length);

  for (const row of shaped.denominations) {
    assert.equal(
      row.quick_questions_missing + row.quick_answered,
      row.quick_questions_total,
      row.id + ' quick coverage must add up',
    );
    assert.equal(
      row.flagged,
      row.quick_questions_total > 0 && row.quick_answered === 0,
      row.id + ' flag must mean zero quick-mode answers',
    );
  }
});

test('selected-option audit caps at 100 rows and reports truncation', { skip }, () => {
  const rows = query(SQL.auditSelectedOptions);
  assert.equal(rows.length, 101, 'query fetches 101 rows so truncation is detectable');

  const shaped = shapeAuditSelectedOptions(rows);
  assert.equal(shaped.count, 100);
  assert.equal(shaped.truncated, true);
  assert.equal(shaped.rows.length, 100);

  for (const row of shaped.rows) {
    const match = db
      .prepare(
        'SELECT 1 FROM answer_options WHERE question_id = ? AND answer_text = ? LIMIT 1',
      )
      .get(row.question_id, row.answer_text);
    assert.equal(match, undefined, 'reported rows must not match an answer option');
  }
});

test('stale denomination audit returns active denominations without quick coordinates', { skip }, () => {
  const rows = query(SQL.staleDenominations);
  const expected = db
    .prepare(
      "SELECT COUNT(*) AS n FROM denominations d WHERE d.is_active = 1 AND NOT EXISTS (SELECT 1 FROM denomination_compass_coordinates c WHERE c.denomination_id = d.id AND c.mode = 'quick')",
    )
    .get().n;
  assert.equal(rows.length, expected);

  const shaped = shapeStaleDenominations(rows);
  assert.equal(shaped.mode, 'quick');
  assert.equal(shaped.count, expected);
  assert.equal(shaped.denominations.length, expected);
});
