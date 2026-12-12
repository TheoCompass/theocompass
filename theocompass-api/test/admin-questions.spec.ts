import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';
const ADMIN_CODE = 'mod';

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

const CANONICAL_AXES = [
	'Theol_Cons_Lib',
	'Social_Cons_Lib',
	'Counter_Pro_Modern',
	'Super_Nat',
	'Cult_Sep_Eng',
	'Cleric_Egal',
	'Div_Hum_Agency',
	'Commun_Indiv',
	'Liturg_Spont',
	'Sacram_Funct',
	'Literal_Crit',
	'Intellect_Exper',
];

const QUESTION = 'GOD_01';
const OPTIONS = [
	{ id: 'GOD_01_A01', text: 'Answer A', label: 'Label A' },
	{ id: 'GOD_01_A02', text: 'Answer B', label: 'Label B' },
	{ id: 'GOD_01_A03', text: 'Grace, through faith', label: 'Label C' },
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
			'X-Admin-Code': ADMIN_CODE,
			...(init.headers ?? {}),
		},
	});
}

/**
 * The question tables live in seed.sql rather than the migrations the test pool
 * applies, so the spec creates the columns the admin module reads.
 */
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
			'CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT)'
		),
	]);
}

async function seedReferenceData(): Promise<void> {
	const statements = [
		env.DB.prepare(
			`INSERT INTO questions (id, category_code, priority_score, full_text,
				include_quick, display_order_quick, include_standard, display_order_standard,
				include_deep, display_order_deep)
			 VALUES (?, 'GOD', 9.5, 'Original question?', 1, 1, 1, 1, 1, 1)`
		).bind(QUESTION),
	];
	for (const [index, option] of OPTIONS.entries()) {
		statements.push(
			env.DB.prepare(
				'INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)'
			).bind(option.id, QUESTION, option.text, option.label, `${option.label} description`)
		);
		statements.push(
			env.DB.prepare(
				`INSERT INTO answer_scoring (answer_id, ${AXES.join(', ')})
				 VALUES (?, ${AXES.map(() => '?').join(', ')})`
			).bind(option.id, ...AXES.map((_, axisIndex) => 10 + axisIndex + index))
		);
	}
	statements.push(
		env.DB.prepare(
			'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, ?, ?)'
		).bind('DENOM_001', QUESTION, 'Answer A'),
		env.DB.prepare(
			'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, ?, ?)'
		).bind('DENOM_002', QUESTION, 'Answer B, Grace, through faith'),
		env.DB.prepare(
			'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, ?, ?)'
		).bind('DENOM_003', QUESTION, 'Grace, through faith'),
	);
	await env.DB.batch(statements);
}

async function storedSelections(): Promise<Record<string, string>> {
	const result = await env.DB.prepare(
		'SELECT denomination_id, answer_text FROM denomination_selected_options WHERE question_id = ? ORDER BY denomination_id'
	)
		.bind(QUESTION)
		.all<{ denomination_id: string; answer_text: string }>();
	return Object.fromEntries(
		(result.results ?? []).map((row) => [row.denomination_id, row.answer_text])
	);
}

async function countRows(table: string): Promise<number> {
	const row = await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first<{
		total: number;
	}>();
	return Number(row?.total ?? 0);
}

/** Existing options as the edit form would send them back. */
function submittedOptions(overrides: Record<string, string> = {}, extra: Array<Record<string, unknown>> = []) {
	return [
		...OPTIONS.map((option) => ({
			id: option.id,
			answer_text: overrides[option.id] ?? option.text,
			theological_label: option.label,
			description: `${option.label} description`,
		})),
		...extra,
	];
}

const metadata = {
	include_quick: 1,
	include_standard: 1,
	include_deep: 1,
	display_order_quick: 1,
	display_order_standard: 1,
	display_order_deep: 1,
};

beforeEach(async () => {
	await ensureSchema();
	await env.DB.batch([
		env.DB.prepare('DELETE FROM questions'),
		env.DB.prepare('DELETE FROM answer_options'),
		env.DB.prepare('DELETE FROM answer_scoring'),
		env.DB.prepare('DELETE FROM denomination_selected_options'),
	]);
	await seedReferenceData();
});

describe('admin questions list', () => {
	it('rejects a request without the admin code', async () => {
		const listed = await dispatch(new IncomingRequest(`${API}/api/admin/questions`));
		expect(listed.status).toBe(401);
		expect(await listed.json()).toEqual({ ok: false, error: 'Invalid admin code.' });

		const created = await dispatch(
			new IncomingRequest(`${API}/api/admin/questions`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ full_text: 'x', options: [] }),
			})
		);
		expect(created.status).toBe(401);
	});

	it('lists questions with the scoring and validation summary', async () => {
		const response = await dispatch(adminRequest('/api/admin/questions'));
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			total: number;
			categories: string[];
			data: Array<{
				id: string;
				option_count: number;
				scored_count: number;
				needs_scoring: boolean;
				validation: { ok: boolean };
			}>;
		};
		expect(body.ok).toBe(true);
		expect(body.categories).toEqual(['GOD']);
		expect(body.total).toBe(1);
		const [row] = body.data;
		expect(row.id).toBe(QUESTION);
		expect(row.option_count).toBe(3);
		expect(row.scored_count).toBe(3);
		expect(row.needs_scoring).toBe(false);
		expect(row.validation.ok).toBe(true);
	});
});

describe('admin question create', () => {
	it('creates the question, its options and zeroed scoring in one batch', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/questions', {
				method: 'POST',
				body: JSON.stringify({
					category_code: 'GOD',
					full_text: 'New question?',
					priority_score: 7,
					include_quick: 0,
					include_standard: 0,
					include_deep: 1,
					display_order_deep: 9,
					options: [
						{ answer_text: 'Option one', theological_label: 'One' },
						{ answer_text: 'Option two', theological_label: 'Two', description: 'second' },
					],
				}),
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			record: {
				id: string;
				option_count: number;
				scored_count: number;
				options: Array<{ id: string; answer_text: string; scoring: Record<string, number> }>;
				validation: { ok: boolean };
			};
			errors: unknown[];
			warnings: Array<{ rule: string }>;
		};
		expect(body.ok).toBe(true);
		expect(body.errors).toEqual([]);
		expect(body.record.id).toBe('GOD_02');
		expect(body.record.option_count).toBe(2);
		expect(body.record.scored_count).toBe(2);
		expect(body.record.validation.ok).toBe(true);
		expect(body.warnings).toEqual([]);
		expect(body.record.options.map((option) => option.answer_text)).toEqual([
			'Option one',
			'Option two',
		]);

		const question = await env.DB.prepare(
			'SELECT full_text, include_deep, include_quick, display_order_deep FROM questions WHERE id = ?'
		)
			.bind('GOD_02')
			.first<{ full_text: string; include_deep: number; include_quick: number; display_order_deep: number }>();
		expect(question).toEqual({
			full_text: 'New question?',
			include_deep: 1,
			include_quick: 0,
			display_order_deep: 9,
		});

		const options = await env.DB.prepare(
			'SELECT id, answer_text FROM answer_options WHERE question_id = ? ORDER BY id'
		)
			.bind('GOD_02')
			.all<{ id: string; answer_text: string }>();
		expect(options.results?.map((row) => row.answer_text)).toEqual(['Option one', 'Option two']);
		for (const option of options.results ?? []) {
			const scoring = await env.DB.prepare(
				`SELECT ${AXES.join(', ')} FROM answer_scoring WHERE answer_id = ?`
			)
				.bind(option.id)
				.first<Record<string, number>>();
			expect(scoring).not.toBeNull();
			expect(AXES.map((axis) => scoring?.[axis])).toEqual(AXES.map(() => 0));
		}

		// Zero is a valid vector, so a new question is already complete: it is
		// listed as scored rather than parked in the missing-vector queue.
		const listed = await dispatch(adminRequest('/api/admin/questions'));
		const listBody = (await listed.json()) as {
			data: Array<{ id: string; scored_count: number; option_count: number }>;
		};
		const created = listBody.data.find((row) => row.id === 'GOD_02')!;
		expect(created).toBeDefined();
		expect(created.scored_count).toBe(2);
		expect(created.option_count).toBe(2);

		const detail = await dispatch(adminRequest('/api/admin/questions/GOD_02'));
		const detailBody = (await detail.json()) as {
			record: { options: Array<{ scoring: Record<string, number> }> };
		};
		expect(detailBody.record.options).toHaveLength(2);
		expect(detailBody.record.options[0].scoring['Theol_Cons_Lib']).toBe(0);
	});

	it('rejects a question with fewer than two options without writing', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/questions', {
				method: 'POST',
				body: JSON.stringify({
					category_code: 'GOD',
					full_text: 'Lonely question?',
					priority_score: 4,
					...metadata,
					options: [{ answer_text: 'Only option', theological_label: 'Only' }],
				}),
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ rule: string }>;
		};
		expect(body.ok).toBe(false);
		expect(body.errors.map((error) => error.rule)).toContain('question_option_count');
		expect(await countRows('questions')).toBe(1);
		expect(await countRows('answer_options')).toBe(OPTIONS.length);
		expect(await countRows('answer_scoring')).toBe(OPTIONS.length);
	});
});

describe('admin question edit', () => {
	it('edits the metadata and leaves the options alone', async () => {
		const response = await dispatch(
			adminRequest(`/api/admin/questions/${QUESTION}`, {
				method: 'PATCH',
				body: JSON.stringify({
					full_text: 'Revised question?',
					priority_score: 3.5,
					display_order_quick: 12,
				}),
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			record: { full_text: string; priority_score: number; option_count: number };
			warnings: unknown[];
		};
		expect(body.ok).toBe(true);
		expect(body.record.full_text).toBe('Revised question?');
		expect(body.record.priority_score).toBe(3.5);
		expect(body.record.option_count).toBe(3);
		expect(body.warnings).toEqual([]);

		const question = await env.DB.prepare(
			'SELECT full_text, priority_score, display_order_quick FROM questions WHERE id = ?'
		)
			.bind(QUESTION)
			.first<{ full_text: string; priority_score: number; display_order_quick: number }>();
		expect(question).toEqual({
			full_text: 'Revised question?',
			priority_score: 3.5,
			display_order_quick: 12,
		});
		const options = await env.DB.prepare(
			'SELECT id FROM answer_options WHERE question_id = ? ORDER BY id'
		)
			.bind(QUESTION)
			.all<{ id: string }>();
		expect(options.results?.map((row) => row.id)).toEqual(OPTIONS.map((option) => option.id));
	});

	it('adds a third option with one zeroed scoring row', async () => {
		const response = await dispatch(
			adminRequest(`/api/admin/questions/${QUESTION}`, {
				method: 'PATCH',
				body: JSON.stringify({
					...metadata,
					full_text: 'Original question?',
					priority_score: 9.5,
					options: [
						...submittedOptions({}, [
							{ answer_text: 'Answer D', theological_label: 'Label D' },
						]),
					],
				}),
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			record: {
				option_count: number;
				scored_count: number;
				options: Array<{ id: string; answer_text: string; scoring: Record<string, number> }>;
			};
		};
		expect(body.record.option_count).toBe(4);
		expect(body.record.scored_count).toBe(4);
		const added = body.record.options.find((option) => option.answer_text === 'Answer D');
		expect(added).toBeDefined();
		expect(added?.id).toBe('GOD_01_A04');
		expect(CANONICAL_AXES.map((axis) => added?.scoring[axis])).toEqual(
			CANONICAL_AXES.map(() => 0)
		);

		expect(await countRows('answer_options')).toBe(4);
		expect(await countRows('answer_scoring')).toBe(4);
		const zeroed = await env.DB.prepare(
			`SELECT COUNT(*) AS total FROM answer_scoring
			  WHERE answer_id = ?
			    AND ${AXES.map((axis) => `${axis} = 0`).join(' AND ')}`
		)
			.bind('GOD_01_A04')
			.first<{ total: number }>();
		expect(Number(zeroed?.total)).toBe(1);
	});

	it('cascades an answer_text change into denomination_selected_options', async () => {
		const response = await dispatch(
			adminRequest(`/api/admin/questions/${QUESTION}`, {
				method: 'PATCH',
				body: JSON.stringify({
					...metadata,
					full_text: 'Original question?',
					priority_score: 9.5,
					options: submittedOptions({
						GOD_01_A01: 'Answer A revised',
						GOD_01_A02: 'Answer B revised',
					}),
				}),
			})
		);
		expect(response.status).toBe(200);
		expect(await storedSelections()).toEqual({
			DENOM_001: 'Answer A revised',
			DENOM_002: 'Answer B revised, Grace, through faith',
			DENOM_003: 'Grace, through faith',
		});

		const texts = await env.DB.prepare(
			'SELECT id, answer_text FROM answer_options WHERE question_id = ? ORDER BY id'
		)
			.bind(QUESTION)
			.all<{ id: string; answer_text: string }>();
		expect(texts.results?.map((row) => row.answer_text)).toEqual([
			'Answer A revised',
			'Answer B revised',
			'Grace, through faith',
		]);
	});

	it('refuses to remove an option a denomination still selects', async () => {
		const response = await dispatch(
			adminRequest(`/api/admin/questions/${QUESTION}`, {
				method: 'PATCH',
				body: JSON.stringify({
					...metadata,
					full_text: 'Original question?',
					priority_score: 9.5,
					options: submittedOptions().filter((option) => option.id !== 'GOD_01_A03'),
				}),
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ rule: string; message: string }>;
		};
		expect(body.ok).toBe(false);
		const inUse = body.errors.find((error) => error.rule === 'answer_option_in_use');
		expect(inUse).toBeDefined();
		expect(inUse?.message).toContain('DENOM_002');
		expect(inUse?.message).toContain('DENOM_003');

		expect(await countRows('answer_options')).toBe(3);
		expect(await countRows('answer_scoring')).toBe(3);
		expect(await storedSelections()).toEqual({
			DENOM_001: 'Answer A',
			DENOM_002: 'Answer B, Grace, through faith',
			DENOM_003: 'Grace, through faith',
		});
	});

	it('removes an unreferenced option and its scoring row', async () => {
		await env.DB.prepare(
			"DELETE FROM denomination_selected_options WHERE denomination_id IN ('DENOM_002', 'DENOM_003')"
		).run();
		const response = await dispatch(
			adminRequest(`/api/admin/questions/${QUESTION}`, {
				method: 'PATCH',
				body: JSON.stringify({
					...metadata,
					full_text: 'Original question?',
					priority_score: 9.5,
					options: submittedOptions().filter((option) => option.id !== 'GOD_01_A03'),
				}),
			})
		);
		expect(response.status).toBe(200);
		expect(await countRows('answer_options')).toBe(2);
		expect(await countRows('answer_scoring')).toBe(2);
		const removed = await env.DB.prepare('SELECT id FROM answer_options WHERE id = ?')
			.bind('GOD_01_A03')
			.first();
		expect(removed).toBeNull();
	});
});
