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

function zeros(): Record<string, number> {
	return Object.fromEntries(AXES.map((axis) => [axis, 0] as const));
}

function axesWith(overrides: Record<string, number> = {}): Record<string, number> {
	return Object.fromEntries(AXES.map((axis, index) => [axis, overrides[axis] ?? index + 1]));
}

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
			'CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, category_code TEXT, priority_score REAL, full_text TEXT, include_quick INTEGER, display_order_quick REAL, include_standard INTEGER, display_order_standard REAL, include_deep INTEGER, display_order_deep REAL)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS answer_options (id TEXT PRIMARY KEY, question_id TEXT, answer_text TEXT, theological_label TEXT, description TEXT)'
		),
		env.DB.prepare(
			`CREATE TABLE IF NOT EXISTS answer_scoring (answer_id TEXT PRIMARY KEY, ${AXES.join(', ')})`
		),
		env.DB.prepare(
			`CREATE TABLE IF NOT EXISTS hidden_dimensions (question_id TEXT PRIMARY KEY, ${AXES.join(', ')})`
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT, answer_option_id TEXT, answer_option_ids TEXT)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS source_refs (id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL, field_name TEXT, citation_text TEXT NOT NULL, url TEXT, retrieved_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)'
		),
	]);
}

async function seed(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO questions (id, category_code, priority_score, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep)
			 VALUES (?, ?, ?, ?, 1, ?, 1, ?, 1, ?)`
		).bind('GOD_01', 'GOD', 1, 'Original question text', 1, 1, 1),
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
		).bind('GOD_01_A02', ...AXES.map((_, index) => index + 1)),
	]);
}

function importPath(id = 'GOD_01'): string {
	return `/api/admin/questions/${id}/import`;
}

function optionPayload(overrides: Record<string, unknown> = {}) {
	return [
		{
			id: 'GOD_01_A01',
			answer_text: 'Answer A',
			theological_label: 'Label A',
			description: 'Description A',
			axes: axesWith(),
			...overrides,
		},
		{
			id: 'GOD_01_A02',
			answer_text: 'Answer B',
			theological_label: 'Label B',
			description: 'Description B',
			axes: axesWith(),
		},
	];
}

async function storedSelections(): Promise<Record<string, string>> {
	const result = await env.DB.prepare(
		'SELECT denomination_id, answer_text FROM denomination_selected_options WHERE question_id = ? ORDER BY denomination_id'
	)
		.bind('GOD_01')
		.all<{ denomination_id: string; answer_text: string }>();
	return Object.fromEntries(
		(result.results ?? []).map((row) => [row.denomination_id, row.answer_text])
	);
}

describe('import /api/admin/questions/:id/import', () => {
	beforeEach(async () => {
		await ensureSchema();
		await env.DB.batch([
			env.DB.prepare('DELETE FROM questions'),
			env.DB.prepare('DELETE FROM answer_options'),
			env.DB.prepare('DELETE FROM answer_scoring'),
			env.DB.prepare('DELETE FROM hidden_dimensions'),
			env.DB.prepare('DELETE FROM denomination_selected_options'),
			env.DB.prepare('DELETE FROM source_refs'),
		]);
		await seed();
	});

	it('dry_run returns the diff for metadata, options and hidden and writes nothing', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					full_text: 'Edited question text',
					options: optionPayload({ answer_text: 'Answer A edited' }),
					hidden: axesWith(),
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
		};
		expect(body.ok).toBe(true);
		expect(body.dry_run).toBe(true);
		expect(body.diff).toContainEqual(
			expect.objectContaining({ field: 'full_text', before: 'Original question text', after: 'Edited question text' })
		);
		expect(body.diff).toContainEqual(
			expect.objectContaining({ field: 'options[GOD_01_A01].answer_text', after: 'Answer A edited' })
		);
		expect(body.diff).toContainEqual(
			expect.objectContaining({ field: 'hidden.Theol_Cons_Lib', before: null, after: 1 })
		);
		expect(body.source_diff).toEqual([]);

		const stored = await env.DB.prepare('SELECT full_text FROM questions WHERE id = ?')
			.bind('GOD_01')
			.first<{ full_text: string }>();
		expect(stored?.full_text).toBe('Original question text');
		const option = await env.DB.prepare('SELECT answer_text FROM answer_options WHERE id = ?')
			.bind('GOD_01_A01')
			.first<{ answer_text: string }>();
		expect(option?.answer_text).toBe('Answer A');
		const hidden = await env.DB.prepare('SELECT COUNT(*) AS total FROM hidden_dimensions').first<{ total: number }>();
		expect(hidden?.total).toBe(0);
	});

	it('dry_run previews source changes and removals without writing', async () => {
		await env.DB.prepare(
			`INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		)
			.bind('questions', 'GOD_01', 'full_text', 'Old source', 'https://example.com/old', null)
			.run();
		await env.DB.prepare(
			`INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		)
			.bind('answer_options', 'GOD_01_A02', 'answer_text', 'Removed source', null, null)
			.run();

		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					sources: [
						{
							table_name: 'questions',
							row_id: 'GOD_01',
							field_name: 'full_text',
							citation_text: 'New source',
							url: 'https://example.com/new',
							retrieved_at: '2026-12-09',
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
				row_id: string;
				before: { citation_text: string } | null;
				after: { citation_text: string } | null;
			}>;
		};
		expect(body.ok).toBe(true);
		expect(body.source_diff).toContainEqual(
			expect.objectContaining({
				action: 'changed',
				row_id: 'GOD_01',
				before: expect.objectContaining({ citation_text: 'Old source' }),
				after: expect.objectContaining({ citation_text: 'New source' }),
			})
		);
		expect(body.source_diff).toContainEqual(
			expect.objectContaining({
				action: 'removed',
				row_id: 'GOD_01_A02',
				before: expect.objectContaining({ citation_text: 'Removed source' }),
				after: null,
			})
		);

		const stored = await env.DB.prepare(
			'SELECT citation_text FROM source_refs ORDER BY citation_text'
		).all<{ citation_text: string }>();
		expect(stored.results.map((row) => row.citation_text)).toEqual(['Old source', 'Removed source']);
	});

	it('applies metadata, option axes, a created hidden row and sources in one batch', async () => {
		await env.DB.prepare(
			`INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		)
			.bind('answer_options', 'GOD_01_A02', 'answer_text', 'Stale option source', null, null)
			.run();

		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					full_text: 'Edited question text',
					priority_score: 2,
					options: optionPayload({ answer_text: 'Answer A edited', axes: axesWith({ theol_cons_lib: 90 }) }),
					hidden: axesWith({ super_nat: 80 }),
					sources: [
						{
							table_name: 'questions',
							row_id: 'GOD_01',
							field_name: 'full_text',
							citation_text: 'A systematic theology',
							url: 'https://example.com/theology',
							retrieved_at: '2026-12-09',
						},
					],
					dry_run: false,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(200);

		const question = await env.DB.prepare('SELECT full_text, priority_score FROM questions WHERE id = ?')
			.bind('GOD_01')
			.first<{ full_text: string; priority_score: number }>();
		expect(question?.full_text).toBe('Edited question text');
		expect(question?.priority_score).toBe(2);

		const option = await env.DB.prepare('SELECT answer_text FROM answer_options WHERE id = ?')
			.bind('GOD_01_A01')
			.first<{ answer_text: string }>();
		expect(option?.answer_text).toBe('Answer A edited');

		const scoring = await env.DB.prepare(
			'SELECT theol_cons_lib, super_nat FROM answer_scoring WHERE answer_id = ?'
		)
			.bind('GOD_01_A01')
			.first<{ theol_cons_lib: number; super_nat: number }>();
		expect(scoring?.theol_cons_lib).toBe(90);

		const hidden = await env.DB.prepare(
			'SELECT theol_cons_lib, super_nat FROM hidden_dimensions WHERE question_id = ?'
		)
			.bind('GOD_01')
			.first<{ theol_cons_lib: number; super_nat: number }>();
		expect(hidden?.theol_cons_lib).toBe(1);
		expect(hidden?.super_nat).toBe(80);

		const sources = await env.DB.prepare(
			'SELECT citation_text, row_id FROM source_refs ORDER BY citation_text'
		).all<{ citation_text: string; row_id: string }>();
		expect(sources.results).toEqual([
			{ citation_text: 'A systematic theology', row_id: 'GOD_01' },
		]);
	});

	it('cascades an answer_text rename into denomination_selected_options on apply only', async () => {
		const original = {
			DENOM_001: 'Answer A',
			DENOM_002: 'Answer A, Answer B',
			DENOM_003: 'Answer B',
			DENOM_004: 'Answer A, Answer B',
		};
		const insert = (denomination: string, ids: string[] | null, single: string | null) =>
			env.DB.prepare(
				'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text, answer_option_id, answer_option_ids) VALUES (?, ?, ?, ?, ?)'
			).bind(denomination, 'GOD_01', original[denomination as keyof typeof original], single, ids === null ? null : JSON.stringify(ids));
		// DENOM_001 and DENOM_002 carry option ids (single and multi-select);
		// DENOM_003 and DENOM_004 predate the reference columns and are legacy text-only rows.
		await env.DB.batch([
			insert('DENOM_001', null, 'GOD_01_A01'),
			insert('DENOM_002', ['GOD_01_A01', 'GOD_01_A02'], null),
			insert('DENOM_003', null, null),
			insert('DENOM_004', null, null),
		]);

		const options = optionPayload();
		options[0] = { ...options[0], answer_text: 'Answer A revised' };
		const payload = { options, dry_run: true };
		const dry = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify(payload),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(dry.status).toBe(200);
		expect(await storedSelections()).toEqual(original);

		const applied = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({ ...payload, dry_run: false }),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(applied.status).toBe(200);
		expect(await storedSelections()).toEqual({
			DENOM_001: 'Answer A revised',
			DENOM_002: 'Answer A revised, Answer B',
			DENOM_003: 'Answer B',
			DENOM_004: 'Answer A revised, Answer B',
		});
		const stored = await env.DB.prepare(
			'SELECT id, answer_text FROM answer_options WHERE question_id = ? ORDER BY id'
		)
			.bind('GOD_01')
			.all<{ id: string; answer_text: string }>();
		expect(stored.results).toEqual([
			{ id: 'GOD_01_A01', answer_text: 'Answer A revised' },
			{ id: 'GOD_01_A02', answer_text: 'Answer B' },
		]);
	});

	it('rejects an option axis above 100 and writes nothing', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					options: optionPayload({ axes: axesWith({ theol_cons_lib: 101 }) }),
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
		const error = body.errors.find((entry) => entry.rule === 'axis_range');
		expect(error?.message).toContain('101');
		const option = await env.DB.prepare('SELECT COUNT(*) AS total FROM answer_options').first<{ total: number }>();
		expect(option?.total).toBe(2);
	});

	it('rejects an invalid hidden axis', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({
					hidden: axesWith({ super_nat: 150 }),
					dry_run: false,
				}),
				headers: { 'X-Admin-Code': 'mod' },
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as { errors: Array<{ rule: string; message: string }> };
		expect(body.errors.some((entry) => entry.rule === 'axis_range')).toBe(true);
		const hidden = await env.DB.prepare('SELECT COUNT(*) AS total FROM hidden_dimensions').first<{ total: number }>();
		expect(hidden?.total).toBe(0);
	});

	it('rejects a missing admin code', async () => {
		const response = await dispatch(
			adminRequest(importPath(), {
				method: 'POST',
				body: JSON.stringify({ full_text: 'No gate', dry_run: true }),
			})
		);
		expect(response.status).toBe(401);
	});
});
