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

const QUESTION = 'GOD_01';
const OPTION = 'GOD_01_A01';
const OTHER_OPTION = 'GOD_01_A02';

type AxisMap = Record<string, number | string | null>;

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

function vector(offset = 0): AxisMap {
	return Object.fromEntries(AXES.map((axis, index) => [axis, 10 + index + offset]));
}

function patch(path: string, body: unknown, headers: Record<string, string> = {}): Request {
	return adminRequest(path, { method: 'PATCH', body: JSON.stringify(body), headers });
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
	for (const [index, id] of [OPTION, OTHER_OPTION].entries()) {
		statements.push(
			env.DB.prepare(
				'INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES (?, ?, ?, ?, ?)'
			).bind(id, QUESTION, 'Answer ' + String.fromCharCode(65 + index), 'Label ' + index, 'description'),
			env.DB.prepare(
				`INSERT INTO answer_scoring (answer_id, ${AXES.join(', ')})
				 VALUES (?, ${AXES.map(() => '?').join(', ')})`
			).bind(id, ...AXES.map((_, axisIndex) => 10 + axisIndex + index)),
		);
	}
	await env.DB.batch(statements);
}

type StoredScoring = Record<string, number | null>;

async function storedScoring(answerId: string): Promise<StoredScoring | null> {
	return env.DB.prepare(`SELECT ${AXES.join(', ')} FROM answer_scoring WHERE answer_id = ?`)
		.bind(answerId)
		.first<StoredScoring>();
}

type DetailBody = {
	record: {
		options: Array<{ id: string; scoring: Record<string, number | null> | null }>;
		hidden_dimensions: Record<string, number | null> | null;
	};
};

beforeEach(async () => {
	await ensureSchema();
	await env.DB.batch([
		env.DB.prepare('DELETE FROM answer_scoring'),
		env.DB.prepare('DELETE FROM answer_options'),
		env.DB.prepare('DELETE FROM hidden_dimensions'),
		env.DB.prepare('DELETE FROM denomination_selected_options'),
		env.DB.prepare('DELETE FROM questions'),
	]);
	await seedReferenceData();
});

describe('PATCH /api/admin/questions/:id/options/:answerId/scoring', () => {
	it('writes all twelve axes and reflects them in D1', async () => {
		const axes = vector(5);
		const response = await dispatch(
			patch(`/api/admin/questions/${QUESTION}/options/${OPTION}/scoring`, { axes }),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			record: { scoring: Record<string, number | null> };
			errors: unknown[];
		};
		expect(body.ok).toBe(true);
		expect(body.errors).toEqual([]);
		expect(body.record.scoring.Theol_Cons_Lib).toBe(15);

		const stored = await storedScoring(OPTION);
		expect(stored?.theol_cons_lib).toBe(15);
		expect(stored?.intellect_exper).toBe(26);
	});

	it('rejects an out-of-range axis with 422 and writes nothing', async () => {
		const before = await storedScoring(OPTION);
		const axes = { ...vector(5), super_nat: 101 };
		const response = await dispatch(
			patch(`/api/admin/questions/${QUESTION}/options/${OPTION}/scoring`, { axes }),
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ column: string; rule: string; message: string }>;
		};
		expect(body.ok).toBe(false);
		expect(body.errors).toHaveLength(1);
		expect(body.errors[0]?.column).toBe('super_nat');
		expect(body.errors[0]?.rule).toBe('axis_range');
		expect(body.errors[0]?.message).toContain('Super_Nat');

		const after = await storedScoring(OPTION);
		expect(after).toEqual(before);
	});

	it('saves an all-zero vector as a complete vector without a warning', async () => {
		const axes = Object.fromEntries(AXES.map((axis) => [axis, 0]));
		const response = await dispatch(
			patch(`/api/admin/questions/${QUESTION}/options/${OPTION}/scoring`, { axes }),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			errors: unknown[];
			warnings: Array<{ rule: string }>;
		};
		expect(body.ok).toBe(true);
		expect(body.errors).toEqual([]);
		expect(body.warnings).toEqual([]);
		const stored = await storedScoring(OPTION);
		expect(stored?.theol_cons_lib).toBe(0);
	});

	it('stores N/A as NULL and reads it back through GET', async () => {
		const axes = { ...vector(5), super_nat: 'N/A' };
		const response = await dispatch(
			patch(`/api/admin/questions/${QUESTION}/options/${OPTION}/scoring`, { axes }),
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { record: { scoring: Record<string, number | null> } };
		expect(body.record.scoring.Super_Nat).toBeNull();

		const stored = await storedScoring(OPTION);
		expect(stored?.super_nat).toBeNull();

		const detail = (await (
			await dispatch(adminRequest(`/api/admin/questions/${QUESTION}`))
		).json()) as DetailBody;
		const option = detail.record.options.find((entry) => entry.id === OPTION);
		expect(option?.scoring?.Super_Nat).toBeNull();
		expect(option?.scoring?.Theol_Cons_Lib).toBe(15);
	});
});

describe('PATCH /api/admin/questions/:id/hidden', () => {
	it('creates the hidden-dimensions row when the question has none', async () => {
		const before = (await (
			await dispatch(adminRequest(`/api/admin/questions/${QUESTION}`))
		).json()) as DetailBody;
		expect(before.record.hidden_dimensions).toBeNull();

		const axes = vector(3);
		const response = await dispatch(
			patch(`/api/admin/questions/${QUESTION}/hidden`, { axes }),
		);
		expect(response.status).toBe(200);

		const detail = (await (
			await dispatch(adminRequest(`/api/admin/questions/${QUESTION}`))
		).json()) as DetailBody;
		expect(detail.record.hidden_dimensions?.Theol_Cons_Lib).toBe(13);
		expect(detail.record.hidden_dimensions?.Intellect_Exper).toBe(24);
	});

	it('rejects an unknown axis with 422 and creates nothing', async () => {
		const axes = { ...vector(3), mystery_axis: 50 };
		const response = await dispatch(
			patch(`/api/admin/questions/${QUESTION}/hidden`, { axes }),
		);
		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			ok: boolean;
			errors: Array<{ column: string; rule: string }>;
		};
		expect(body.ok).toBe(false);
		expect(body.errors.map((error) => error.rule)).toContain('scoring_axis_unknown');

		const row = await env.DB.prepare('SELECT question_id FROM hidden_dimensions WHERE question_id = ?')
			.bind(QUESTION)
			.first<{ question_id: string }>();
		expect(row).toBeNull();
	});
});

describe('admin code gate', () => {
	it('rejects a scoring PATCH without X-Admin-Code and writes nothing', async () => {
		const before = await storedScoring(OPTION);
		const response = await dispatch(
			new IncomingRequest(`${API}/api/admin/questions/${QUESTION}/options/${OPTION}/scoring`, {
				method: 'PATCH',
				body: JSON.stringify({ axes: vector(5) }),
				headers: { 'Content-Type': 'application/json' },
			}),
		);
		expect(response.status).toBe(401);
		const after = await storedScoring(OPTION);
		expect(after).toEqual(before);
	});
});
