import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';
const LOCAL = 'http://localhost:8787';
const CODE = 'dev-tools-test-code';

async function dispatch(request: Request, targetEnv: typeof env = env): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, targetEnv, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

function profile(
	base: string,
	code?: string,
	targetEnv: typeof env = env
): Promise<Response> {
	const headers: Record<string, string> = {};
	if (code !== undefined) headers['X-Dev-Tools-Code'] = code;
	return dispatch(
		new IncomingRequest(`${base}/api/dev/profile?id=DENOM_T`, { method: 'GET', headers }),
		targetEnv
	);
}

/** A deployed worker that never ran `wrangler secret put DEV_TOOLS_CODE`. */
function withoutSecret(): typeof env {
	const copy = { ...env } as Record<string, unknown>;
	delete copy.DEV_TOOLS_CODE;
	return copy as typeof env;
}

beforeEach(async () => {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM denomination_selected_options'),
		env.DB.prepare('DELETE FROM denomination_answers'),
		env.DB.prepare('DELETE FROM answer_options'),
		env.DB.prepare(
			"INSERT INTO answer_options (id, question_id, answer_text) VALUES ('A1', 'Q1', 'Yes')"
		),
		env.DB.prepare(
			"INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES ('DENOM_T', 'Q1', 'Certain', 'Accepting')"
		),
		env.DB.prepare(
			"INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_T', 'Q1', 'Yes')"
		),
	]);
});

describe('the developer profile route', () => {
	it('answers a deployed request carrying the configured code', async () => {
		const response = await profile(API, CODE);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			Q1: { questionId: 'Q1', answerId: 'A1', certainty: 3, tolerance: 4, isSilence: false },
		});
	});

	it('refuses a deployed request with no code or the wrong one', async () => {
		for (const code of [undefined, 'not-the-code']) {
			const response = await profile(API, code);
			expect(response.status).toBe(404);
			expect(await response.json()).toEqual({ error: 'Not found' });
		}
	});

	it('stays locked on a deployment whose worker has no DEV_TOOLS_CODE secret', async () => {
		const response = await profile(API, 'mod', withoutSecret());
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: 'Not found' });
	});

	it('still answers localhost without a code', async () => {
		expect((await profile(LOCAL)).status).toBe(200);
	});

	it('lets browsers send the code header through CORS', async () => {
		const response = await dispatch(
			new IncomingRequest(`${API}/api/dev/profile`, { method: 'OPTIONS' })
		);
		expect(response.headers.get('Access-Control-Allow-Headers')).toContain('X-Dev-Tools-Code');
	});
});
