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

/** Two quick questions, four options: enough for a full save and a 422. */
const QUESTIONS = ['GOD_01', 'CHR_01'];
const OPTIONS = [
	{ id: 'opt-god-a', question: 'GOD_01', text: 'Answer A' },
	{ id: 'opt-god-b', question: 'GOD_01', text: 'Answer B' },
	{ id: 'opt-chr-c', question: 'CHR_01', text: 'Answer C' },
	{ id: 'opt-chr-d', question: 'CHR_01', text: 'Answer D' },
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
 * The denomination tables live in seed.sql rather than the migrations the test
 * pool applies, so the spec creates the columns the admin module reads.
 */
async function ensureSchema(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denominations (id TEXT PRIMARY KEY, name TEXT, family TEXT, founded_year TEXT, region_origin TEXT, description TEXT, is_active INTEGER DEFAULT 1, est_members_global REAL)'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denomination_answers (denomination_id TEXT, question_id TEXT, certainty REAL, tolerance REAL, PRIMARY KEY (denomination_id, question_id))'
		),
		env.DB.prepare(
			'CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT)'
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
	]);
}

async function seedReferenceData(): Promise<void> {
	const statements = [];
	for (const family of ['Catholic', 'Protestant']) {
		statements.push(
			env.DB.prepare(
				'INSERT INTO denomination_families (family_name, century, region_origin, approx_members, description) VALUES (?, ?, ?, ?, ?)',
			).bind(family, '1st', 'Global', 1000, `${family} family`)
		);
	}
	for (const [index, questionId] of QUESTIONS.entries()) {
		statements.push(
			env.DB.prepare(
				`INSERT INTO questions (id, category_code, priority_score, full_text,
					include_quick, display_order_quick, include_standard, display_order_standard,
					include_deep, display_order_deep)
				 VALUES (?, ?, ?, ?, 1, ?, 1, ?, 1, ?)`,
			).bind(questionId, 'Test', index + 1, `Question ${questionId}`, index + 1, index + 1, index + 1)
		);
	}
	for (const option of OPTIONS) {
		statements.push(
			env.DB.prepare(
				'INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)',
			).bind(option.id, option.question, option.text, `${option.text} label`, `${option.text} description`)
		);
		statements.push(
			env.DB.prepare(
				`INSERT INTO answer_scoring (answer_id, ${AXES.join(', ')})
				 VALUES (?, ${AXES.map(() => '?').join(', ')})`,
			).bind(option.id, ...AXES.map((_, index) => 10 + index))
		);
	}
	statements.push(
		env.DB.prepare(
			'INSERT INTO denominations (id, name, family, founded_year, region_origin, description, is_active, est_members_global) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
		).bind('DENOM_032', 'Roman Catholic Church, Latin Rite', 'Catholic', '1054', 'Rome', 'Original description', 1300000000)
	);
	statements.push(
		env.DB.prepare(
			'INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, ?, ?, ?)',
		).bind('DENOM_032', 'GOD_01', 'Certain', 'Discerning')
	);
	statements.push(
		env.DB.prepare(
			'INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, ?, ?, ?)',
		).bind('DENOM_032', 'CHR_01', 'Pretty Sure', 'Charitable')
	);
	statements.push(
		env.DB.prepare(
			'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, ?, ?)',
		).bind('DENOM_032', 'GOD_01', 'Answer A')
	);
	statements.push(
		env.DB.prepare(
			'INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, ?, ?)',
		).bind('DENOM_032', 'CHR_01', 'Answer C')
	);
	await env.DB.batch(statements);
}

type AnswerState = { certainty: string | null; tolerance: string | null };

async function storedAnswer(questionId: string): Promise<AnswerState | null> {
	return env.DB.prepare(
		'SELECT certainty, tolerance FROM denomination_answers WHERE denomination_id = ? AND question_id = ?'
	)
		.bind('DENOM_032', questionId)
		.first<AnswerState>();
}

async function storedOptionText(questionId: string): Promise<string | null> {
	const row = await env.DB.prepare(
		'SELECT answer_text FROM denomination_selected_options WHERE denomination_id = ? AND question_id = ?'
	)
		.bind('DENOM_032', questionId)
		.first<{ answer_text: string | null }>();
	return row?.answer_text ?? null;
}

async function storedDenomination(): Promise<Record<string, unknown> | null> {
	return env.DB.prepare('SELECT * FROM denominations WHERE id = ?').bind('DENOM_032').first();
}

beforeEach(async () => {
	await ensureSchema();
	await env.DB.batch([
		env.DB.prepare('DELETE FROM denomination_selected_options'),
		env.DB.prepare('DELETE FROM denomination_answers'),
		env.DB.prepare('DELETE FROM denominations'),
		env.DB.prepare('DELETE FROM answer_scoring'),
		env.DB.prepare('DELETE FROM answer_options'),
		env.DB.prepare('DELETE FROM questions'),
		env.DB.prepare('DELETE FROM denomination_families'),
	]);
	await seedReferenceData();
});

describe('GET /api/admin/denominations', () => {
	it('returns the validation column computed with shared/rules', async () => {
		const response = await dispatch(adminRequest('/api/admin/denominations?filter=all'));
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			data: Array<{ id: string; quick_answered: number; quick_total: number; validation: { ok: boolean } }>;
		};
		const row = body.data.find((entry) => entry.id === 'DENOM_032');
		expect(row).toBeDefined();
		expect(row?.quick_answered).toBe(2);
		expect(row?.quick_total).toBe(2);
		expect(row?.validation.ok).toBe(true);

		await env.DB.prepare(
			"UPDATE denomination_selected_options SET answer_text = 'Nonsense' WHERE denomination_id = ? AND question_id = ?"
		)
			.bind('DENOM_032', 'GOD_01')
			.run();
		const errorsOnly = (await (
			await dispatch(adminRequest('/api/admin/denominations?filter=errors'))
		).json()) as { data: Array<{ id: string; validation: { ok: boolean; first_error: string } }> };
		expect(errorsOnly.data).toHaveLength(1);
		expect(errorsOnly.data[0]?.id).toBe('DENOM_032');
		expect(errorsOnly.data[0]?.validation.first_error).toContain('was not found');
	});

	it('reads a non-empty scoring vector for each selected answer', async () => {
		// D1 answers with lowercase column names while shared/rules speaks the
		// canonical spelling; before the case-insensitive read every axis came
		// back null, which no other assertion here noticed.
		const response = await dispatch(adminRequest('/api/admin/denominations/DENOM_032'));
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			data: { scoring: Record<string, Record<string, number | null>> };
		};
		const vectors = Object.values(body.data.scoring ?? {});
		expect(vectors.length).toBeGreaterThan(0);
		const nonZero = vectors.some((vector) =>
			Object.values(vector).some((value) => typeof value === 'number' && value !== 0)
		);
		expect(nonZero).toBe(true);
	});
});

describe('save /api/admin/denominations/:id', () => {
	it('writes the denomination and its answers in one batch', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/denominations/DENOM_032', {
				method: 'POST',
				body: JSON.stringify({
					name: 'Roman Catholic Church (Latin Rite)',
					family: 'Catholic',
					is_active: true,
					description: 'Updated description',
					answers: [
						{ question_id: 'GOD_01', answer_text: 'Answer B', certainty: 'Certain', tolerance: 'Discerning' },
						{ question_id: 'CHR_01', answer_text: 'Answer D', certainty: 'Not Sure', tolerance: 'Salvation issue' },
					],
				}),
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			data: { answers: Array<{ question_id: string }>; validation: { ok: boolean } };
		};
		expect(body.ok).toBe(true);
		expect(body.data.validation.ok).toBe(true);
		expect(body.data.answers).toHaveLength(2);

		const denomination = await storedDenomination();
		expect(denomination?.name).toBe('Roman Catholic Church (Latin Rite)');
		expect(denomination?.description).toBe('Updated description');
		expect(await storedAnswer('GOD_01')).toEqual({
			certainty: 'Certain',
			tolerance: 'Discerning',
		});
		expect(await storedAnswer('CHR_01')).toEqual({
			certainty: 'Not Sure',
			tolerance: 'Salvation issue',
		});
		expect(await storedOptionText('GOD_01')).toBe('Answer B');
		expect(await storedOptionText('CHR_01')).toBe('Answer D');

		const selected = await env.DB.prepare(
			'SELECT question_id, answer_text FROM denomination_selected_options WHERE denomination_id = ? ORDER BY question_id'
		)
			.bind('DENOM_032')
			.all<{ question_id: string; answer_text: string }>();
		expect(selected.results).toEqual([
			{ question_id: 'CHR_01', answer_text: 'Answer D' },
			{ question_id: 'GOD_01', answer_text: 'Answer B' },
		]);
	});

	it('returns 422 with the shared error shape and writes nothing', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/denominations/DENOM_032', {
				method: 'POST',
				body: JSON.stringify({
					name: 'Changed name',
					family: 'Catholic',
					is_active: true,
					description: 'Changed description',
					answers: [
						{ question_id: 'GOD_01', answer_text: 'Nonsense', certainty: 'Certain', tolerance: 'Discerning' },
					],
				}),
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ row: number; column: string; rule: string; message: string }>;
		};
		expect(body.ok).toBe(false);
		expect(body.errors).toHaveLength(1);
		expect(body.errors[0]).toMatchObject({ row: 1, column: 'GOD_01_Answer', rule: 'denomination_answer_text_matches_option' });
		expect(body.errors[0]?.message).toContain('was not found');

		expect((await storedDenomination())?.name).toBe('Roman Catholic Church, Latin Rite');
		expect((await storedDenomination())?.description).toBe('Original description');
		expect(await storedOptionText('GOD_01')).toBe('Answer A');
		expect(await storedOptionText('CHR_01')).toBe('Answer C');
	});

	it('PATCH changes one answer and leaves the others intact', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/denominations/DENOM_032', {
				method: 'PATCH',
				body: JSON.stringify({
					answers: [
						{ question_id: 'GOD_01', answer_text: 'Answer B', certainty: 'Leaning', tolerance: 'Charitable' },
					],
				}),
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { data: { answers: Array<{ question_id: string }> } };
		expect(body.data.answers.map((answer) => answer.question_id).sort()).toEqual(['CHR_01', 'GOD_01']);

		expect(await storedOptionText('GOD_01')).toBe('Answer B');
		expect(await storedAnswer('GOD_01')).toEqual({
			certainty: 'Leaning',
			tolerance: 'Charitable',
		});
		expect(await storedOptionText('CHR_01')).toBe('Answer C');
		expect(await storedAnswer('CHR_01')).toEqual({
			certainty: 'Pretty Sure',
			tolerance: 'Charitable',
		});
		expect((await storedDenomination())?.name).toBe('Roman Catholic Church, Latin Rite');
	});

	it('PATCH records a silence (blank answer + canonical pair) and keeps it on later edits', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/denominations/DENOM_032', {
				method: 'PATCH',
				body: JSON.stringify({
					answers: [
						{ question_id: 'GOD_01', answer_text: '', option_ids: [], certainty: 'Certain', tolerance: 'Opposed' },
					],
				}),
			})
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			data: { validation: { ok: boolean }; answers: Array<Record<string, unknown>> };
		};
		expect(body.ok).toBe(true);
		expect(body.data.validation.ok).toBe(true);
		expect(body.data.answers.find((answer) => answer.question_id === 'GOD_01')).toMatchObject({
			answer_text: '',
			certainty: 'Certain',
			tolerance: 'Opposed',
			option_ids: [],
		});
		expect(await storedAnswer('GOD_01')).toEqual({ certainty: 'Certain', tolerance: 'Opposed' });
		expect(await storedOptionText('GOD_01')).toBeNull();
		// The unanswered selection is gone; the other answer is untouched.
		expect(await storedOptionText('CHR_01')).toBe('Answer C');

		// An unrelated PATCH no longer drops the stored silence.
		const second = await dispatch(
			adminRequest('/api/admin/denominations/DENOM_032', {
				method: 'PATCH',
				body: JSON.stringify({
					answers: [{ question_id: 'CHR_01', option_ids: ['opt-chr-d'], certainty: 'Leaning', tolerance: 'Charitable' }],
				}),
			})
		);
		expect(second.status).toBe(200);
		expect(await storedOptionText('CHR_01')).toBe('Answer D');
		expect(await storedAnswer('GOD_01')).toEqual({ certainty: 'Certain', tolerance: 'Opposed' });
		expect(await storedOptionText('GOD_01')).toBeNull();
	});

	it('rejects a blank answer whose labels are not a canonical silence pair', async () => {
		const response = await dispatch(
			adminRequest('/api/admin/denominations/DENOM_032', {
				method: 'POST',
				body: JSON.stringify({
					name: 'Roman Catholic Church, Latin Rite',
					family: 'Catholic',
					is_active: true,
					description: 'Original description',
					answers: [
						{ question_id: 'GOD_01', answer_text: '', option_ids: [], certainty: 'Not Sure', tolerance: 'Charitable' },
					],
				}),
			})
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ row: number; column: string; rule: string }>;
		};
		expect(body.ok).toBe(false);
		expect(body.errors).toContainEqual(
			expect.objectContaining({ rule: 'denomination_silence_pair', column: 'GOD_01_Certainty' })
		);
		expect(await storedOptionText('GOD_01')).toBe('Answer A');
		expect(await storedAnswer('GOD_01')).toEqual({ certainty: 'Certain', tolerance: 'Discerning' });
	});

	it('rejects a missing X-Admin-Code with 401 and writes nothing', async () => {
		const response = await dispatch(
			new IncomingRequest(`${API}/api/admin/denominations/DENOM_032`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ answers: [{ question_id: 'GOD_01', answer_text: 'Answer B' }] }),
			})
		);
		expect(response.status).toBe(401);
		expect(await storedOptionText('GOD_01')).toBe('Answer A');

		const wrong = await dispatch(
			adminRequest('/api/admin/denominations', { headers: { 'X-Admin-Code': 'not-the-code' } })
		);
		expect(wrong.status).toBe(401);
	});
});
