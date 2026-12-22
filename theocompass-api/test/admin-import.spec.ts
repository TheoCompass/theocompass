import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';

const AXES = [
	'theol_cons_lib',
	'social_cons_lib',
	'counter_pro_modern',
	'super_nat',
	'cult_sep_eng',
	'cleric_egal',
	'div_hum_agency',
	'commun_indiv',
	'liturg_spont',
	'sacram_funct',
	'literal_crit',
	'intellect_exper',
];

async function dispatch(request: Request): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, env, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

function adminRequest(path: string, init: RequestInit = {}): Request {
	return new IncomingRequest(`${API}${path}`, {
		...init,
		headers: {
			'Content-Type': 'application/json',
			...(init.headers ?? {}),
		},
	});
}

async function ensureSchema(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denominations (id TEXT PRIMARY KEY, name TEXT, family TEXT, founded_year TEXT, region_origin TEXT, description TEXT, is_active INTEGER DEFAULT 1, est_members_global REAL)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denomination_answers (denomination_id TEXT, question_id TEXT, certainty TEXT, tolerance TEXT, PRIMARY KEY (denomination_id, question_id))'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT, answer_option_id TEXT, answer_option_ids TEXT)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, category_code TEXT, priority_score REAL, full_text TEXT, include_quick INTEGER, display_order_quick REAL, include_standard INTEGER, display_order_standard REAL, include_deep INTEGER, display_order_deep REAL)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS answer_options (id TEXT PRIMARY KEY, question_id TEXT, answer_text TEXT, theological_label TEXT, description TEXT)'
		),
		env.DB.prepare(
			`CREATE TABLE IF NOT EXISTS answer_scoring (answer_id TEXT PRIMARY KEY, ${AXES.join(', ')})`
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denomination_families (family_name TEXT PRIMARY KEY, century TEXT, region_origin TEXT, approx_members REAL, description TEXT)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS source_refs (id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL, field_name TEXT, citation_text TEXT NOT NULL, url TEXT, retrieved_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)'
		),
	]);
}

async function seed(): Promise<void> {
	const statements = [
		env.DB.prepare(
			'INSERT INTO denomination_families (family_name, century, region_origin, approx_members, description) VALUES (?, ?, ?, ?, ?)'
		).bind('Catholic', '1st', 'Global', 1000, 'Catholic family'),
		env.DB.prepare(
			`INSERT INTO questions (id, category_code, priority_score, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep)
			 VALUES (?, ?, ?, ?, 1, ?, 1, ?, 1, ?)`
		).bind('GOD_01', 'GOD', 1, 'Question GOD_01', 1, 1, 1),
		env.DB.prepare(
			'INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)'
		).bind('GOD_01_A01', 'GOD_01', 'Answer A', 'Label A', 'Description A'),
		env.DB.prepare(
			'INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)'
		).bind('GOD_01_A02', 'GOD_01', 'Answer B', 'Label B', 'Description B'),
		env.DB.prepare(
			`INSERT INTO answer_scoring (answer_id, ${AXES.join(', ')}) VALUES (?, ${AXES.map(() => '?').join(', ')})`
		).bind('GOD_01_A01', ...AXES.map((_, index) => index + 1)),
		env.DB.prepare(
			`INSERT INTO answer_scoring (answer_id, ${AXES.join(', ')}) VALUES (?, ${AXES.map(() => '?').join(', ')})`
		).bind('GOD_01_A02', ...AXES.map((_, index) => index + 2)),
		env.DB.prepare(
			'INSERT INTO denominations (id, name, family, founded_year, region_origin, description, is_active, est_members_global) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
		).bind('DENOM_032', 'Original name', 'Catholic', '1054', 'Rome', 'Original description', 1300000000),
		env.DB.prepare(
			'INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, ?, ?, ?)'
		).bind('DENOM_032', 'GOD_01', 'Certain', 'Discerning'),
		env.DB.prepare(
			'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text, answer_option_id) VALUES (?, ?, ?, ?)'
		).bind('DENOM_032', 'GOD_01', 'Answer A', 'GOD_01_A01'),
	];
	await env.DB.batch(statements);
}

function importPath(id = 'DENOM_032'): string {
	return `/api/admin/denominations/${id}/import`;
}

const VALID_ANSWERS = [
	{ question_id: 'GOD_01', option_ids: ['GOD_01_A02'], certainty: 'Certain', tolerance: 'Discerning' },
];

describe('import /api/admin/denominations/:id/import', () => {
	beforeEach(async () => {
		await ensureSchema();
		await env.DB.batch([
			env.DB.prepare('DELETE FROM denominations'),
			env.DB.prepare('DELETE FROM denomination_answers'),
			env.DB.prepare('DELETE FROM denomination_selected_options'),
			env.DB.prepare('DELETE FROM answer_scoring'),
			env.DB.prepare('DELETE FROM answer_options'),
			env.DB.prepare('DELETE FROM questions'),
			env.DB.prepare('DELETE FROM denomination_families'),
			env.DB.prepare('DELETE FROM source_refs'),
		]);
		await seed();
	});

	it('dry_run returns the diff and writes nothing', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					name: 'Renamed tradition',
					answers: VALID_ANSWERS,
					dry_run: true,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			dry_run: boolean;
			diff: Array<Record<string, unknown>>;
			source_diff: Array<Record<string, unknown>>;
			errors: unknown[];
		};
		expect(body.ok).toBe(true);
		expect(body.dry_run).toBe(true);
		expect(body.diff).toContainEqual(
			expect.objectContaining({ field: 'name', before: 'Original name', after: 'Renamed tradition' })
		);
		expect(body.diff).toContainEqual(
			expect.objectContaining({ question_id: 'GOD_01', field: 'answer', before: 'Answer A', after: 'Answer B' })
		);
		expect(body.source_diff).toEqual([]);
		const stored = await env.DB.prepare('SELECT name FROM denominations WHERE id = ?')
			.bind('DENOM_032')
			.first<{ name: string }>();
		expect(stored?.name).toBe('Original name');
		const selections = await env.DB.prepare(
			'SELECT answer_text FROM denomination_selected_options WHERE denomination_id = ? AND question_id = ?'
		)
			.bind('DENOM_032', 'GOD_01')
			.first<{ answer_text: string }>();
		expect(selections?.answer_text).toBe('Answer A');
	});

	it('dry_run previews source additions, removals and changes without writing', async () => {
		await env.DB.prepare(
			`INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		)
			.bind('denomination_answers', 'DENOM_032|GOD_01', 'answer', 'Old citation', 'https://example.com/old', '2026-12-01')
			.run();

		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					name: 'Renamed tradition',
					answers: VALID_ANSWERS,
					sources: [
						{
							table_name: 'denomination_answers',
							row_id: 'DENOM_032|GOD_01',
							field_name: 'answer',
							citation_text: 'New citation',
							url: 'https://example.com/new',
							retrieved_at: '2026-12-09',
						},
						{
							table_name: 'denomination_answers',
							row_id: 'DENOM_032|GOD_01',
							field_name: 'answer',
							citation_text: 'Additional answer citation',
							url: 'https://example.com/extra',
							retrieved_at: null,
						},
					],
					dry_run: true,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			source_diff: Array<{
				action: string;
				field_name: string;
				before: { citation_text: string } | null;
				after: { citation_text: string } | null;
			}>;
		};
		expect(body.ok).toBe(true);
		expect(body.source_diff).toContainEqual(
			expect.objectContaining({
				action: 'changed',
				field_name: 'answer',
				before: expect.objectContaining({ citation_text: 'Old citation' }),
				after: expect.objectContaining({ citation_text: 'New citation' }),
			})
		);
		expect(body.source_diff).toContainEqual(
			expect.objectContaining({
				action: 'added',
				field_name: 'answer',
				after: expect.objectContaining({ citation_text: 'Additional answer citation' }),
			})
		);

		const stored = await env.DB.prepare(
			'SELECT citation_text FROM source_refs WHERE table_name = ? AND row_id = ? ORDER BY field_name'
		)
			.bind('denomination_answers', 'DENOM_032|GOD_01')
			.all<{ citation_text: string }>();
		expect(stored.results.map((row) => row.citation_text)).toEqual(['Old citation']);
	});

	it('applies the record, both answer tables and sources in one batch', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					name: 'Renamed tradition',
					description: 'Imported description',
					answers: VALID_ANSWERS,
					sources: [
						{
							table_name: 'denomination_answers',
							row_id: 'DENOM_032|GOD_01',
							field_name: 'answer',
							citation_text: 'Catechism paragraph',
							url: 'https://example.com/catechism',
							retrieved_at: '2026-12-09',
						},
					],
					dry_run: false,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(200);

		const denomination = await env.DB.prepare(
			'SELECT name, description FROM denominations WHERE id = ?'
		)
			.bind('DENOM_032')
			.first<{ name: string; description: string }>();
		expect(denomination?.name).toBe('Renamed tradition');
		expect(denomination?.description).toBe('Imported description');

		const answer = await env.DB.prepare(
			'SELECT certainty, tolerance FROM denomination_answers WHERE denomination_id = ? AND question_id = ?'
		)
			.bind('DENOM_032', 'GOD_01')
			.first<{ certainty: string; tolerance: string }>();
		expect(answer?.certainty).toBe('Certain');
		expect(answer?.tolerance).toBe('Discerning');

		const selection = await env.DB.prepare(
			'SELECT answer_text, answer_option_id, answer_option_ids FROM denomination_selected_options WHERE denomination_id = ? AND question_id = ?'
		)
			.bind('DENOM_032', 'GOD_01')
			.first<{ answer_text: string; answer_option_id: string | null; answer_option_ids: string | null }>();
		expect(selection?.answer_text).toBe('Answer B');
		expect(selection?.answer_option_id).toBe('GOD_01_A02');
		expect(selection?.answer_option_ids).toBeNull();

		const sources = await env.DB.prepare(
			"SELECT citation_text FROM source_refs WHERE table_name = 'denomination_answers'"
		).all<{ citation_text: string }>();
		expect(sources.results.map((row) => row.citation_text)).toEqual(['Catechism paragraph']);
	});

	it('rejects an option id that belongs to another question and writes nothing', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					name: 'Should not land',
					answers: [
						{
							question_id: 'GOD_01',
							option_ids: ['CHR_01_C01'],
							certainty: 'Certain',
							tolerance: 'Discerning',
						},
					],
					dry_run: false,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ column: string; rule: string; message: string }>;
		};
		expect(body.ok).toBe(false);
		const error = body.errors.find((entry) => entry.column === 'option_ids');
		expect(error?.rule).toBe('denomination_answer_option_unknown');
		expect(error?.message).toContain('CHR_01_C01');
		const stored = await env.DB.prepare('SELECT name FROM denominations WHERE id = ?')
			.bind('DENOM_032')
			.first<{ name: string }>();
		expect(stored?.name).toBe('Original name');
	});

	it('accepts text without ids when the text resolves to an option', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					answers: [
						{
							question_id: 'GOD_01',
							answer_text: 'Answer B',
							certainty: 'Pretty Sure',
							tolerance: 'Charitable',
						},
					],
					dry_run: false,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(200);
		const selection = await env.DB.prepare(
			'SELECT answer_option_id FROM denomination_selected_options WHERE denomination_id = ? AND question_id = ?'
		)
			.bind('DENOM_032', 'GOD_01')
			.first<{ answer_option_id: string | null }>();
		expect(selection?.answer_option_id).toBe('GOD_01_A02');
	});

	it('rejects text that matches no option and names the row', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					answers: [
						{
							question_id: 'GOD_01',
							answer_text: 'Not an option',
							certainty: 'Certain',
							tolerance: 'Discerning',
						},
					],
					dry_run: false,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as { errors: Array<{ column: string; message: string }> };
		const error = body.errors.find((entry) => entry.column === 'answer_text');
		expect(error?.message).toContain('matches none of its options');
	});

	it('rejects a missing admin code', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({ name: 'No gate', dry_run: true }),
			})
		);
		expect(response.status).toBe(401);
	});
});
