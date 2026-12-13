import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

// The generated seed, inlined the same way test/seed-splitter.spec.ts does it:
// tests run inside workerd, so a runtime `readFileSync` cannot see the repo.
import seedSql from '../seed.sql?raw';

// The reference schema is owned by migrations/0011_reference_schema.sql.
//
// test/setup.ts applies the real migrations to an empty database and never
// seeds it, so everything asserted here must exist before a single row is
// written. Delete a CREATE TABLE or CREATE INDEX from the migrations and this
// file goes red; create it only in scripts/generate_sql_seed.py and it goes red
// too, because this database has not run the seeder.
//
// It also pins the two columns 0010 added, because the seed script used to
// re-create denomination_selected_options with three columns and silently drop
// them while D1 still recorded 0010 as applied.

const REFERENCE_TABLES = [
	'denominations',
	'questions',
	'answer_options',
	'denomination_answers',
	'denomination_selected_options',
	'denomination_compass_coordinates',
	'hidden_dimensions',
	'answer_scoring',
	'denomination_families',
	'app_meta',
];

async function tableNames(): Promise<Set<string>> {
	const { results } = await env.DB.prepare(
		"SELECT name FROM sqlite_master WHERE type = 'table'",
	).all<{ name: string }>();
	return new Set(results.map((row) => row.name));
}

describe('reference schema comes from migrations alone', () => {
	it('creates all ten reference tables on a blank database', async () => {
		const tables = await tableNames();
		const missing = REFERENCE_TABLES.filter((table) => !tables.has(table));
		expect(missing, `create these in migrations/: ${missing.join(', ')}`).toEqual([]);
	});

	it('keeps the selected-option columns 0010 adds', async () => {
		const { results } = await env.DB.prepare(
			'PRAGMA table_info(denomination_selected_options)',
		).all<{ name: string }>();
		const columns = results.map((row) => row.name);
		expect(columns).toContain('answer_option_id');
		expect(columns).toContain('answer_option_ids');
	});

	it('creates the option index used by the join', async () => {
		const { results } = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_dso_option'",
		).all<{ name: string }>();
		expect(results).toHaveLength(1);
	});
});

// seed.sql is generated and gitignored. It pins the property the F1 fix bought:
// the seeder writes rows only, and re-derives the two columns 0010 added.
describe('the generated seed is rows, not schema', () => {
	it('never creates or drops a table, and re-derives the 0010 columns', () => {
		expect(seedSql).not.toMatch(/^\s*(CREATE|DROP)\s+(TABLE|INDEX)\b/im);
		expect(seedSql).toMatch(/INSERT OR REPLACE INTO denomination_selected_options/i);
		expect(seedSql).toMatch(/SET answer_option_id\s*=/i);
		expect(seedSql).toMatch(/SET answer_option_ids\s*=/i);
	});
});
