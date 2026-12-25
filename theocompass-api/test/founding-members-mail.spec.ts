import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderEmailHtml, renderEmailText } from '../src/founding-members-mail';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';
const ADMIN_CODE = 'mod';

interface SentMail {
	from: string;
	to: string | string[];
	subject: string;
	replyTo?: string;
	headers?: Record<string, string>;
	text?: string;
	html?: string;
}

let outbox: SentMail[] = [];
let failFor = new Set<string>();

const mailer = {
	async send(message: SentMail) {
		const recipients = Array.isArray(message.to) ? message.to : [message.to];
		for (const recipient of recipients) {
			if (failFor.has(recipient)) throw new Error('boom: mailbox unavailable');
		}
		outbox.push(message);
		return { messageId: `msg-${outbox.length}` };
	},
};

function mailEnv(overrides: Record<string, unknown> = {}) {
	return { ...env, BROADCAST_EMAIL: mailer, ...overrides };
}

async function dispatch(request: Request, overrides: Record<string, unknown> = {}): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, mailEnv(overrides), ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

function adminHeaders(extra: Record<string, string> = {}): Record<string, string> {
	return { 'X-Admin-Code': ADMIN_CODE, ...extra };
}

function listCampaigns(code?: string): Promise<Response> {
	return dispatch(
		new IncomingRequest(`${API}/api/mail/campaigns`, {
			headers: code === undefined ? {} : { 'X-Admin-Code': code },
		}),
	);
}

function createCampaign(body: unknown, code: string | null = ADMIN_CODE): Promise<Response> {
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (code !== null) headers['X-Admin-Code'] = code;
	return dispatch(
		new IncomingRequest(`${API}/api/mail/campaigns`, {
			method: 'POST',
			headers,
			body: JSON.stringify(body),
		}),
	);
}

function sendCampaign(
	id: number,
	body?: unknown,
	overrides: Record<string, unknown> = {},
): Promise<Response> {
	return dispatch(
		new IncomingRequest(`${API}/api/mail/campaigns/${id}/send`, {
			method: 'POST',
			headers: adminHeaders({ 'Content-Type': 'application/json' }),
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		overrides,
	);
}

function retryCampaign(id: number): Promise<Response> {
	return dispatch(
		new IncomingRequest(`${API}/api/mail/campaigns/${id}/retry`, {
			method: 'POST',
			headers: adminHeaders(),
		}),
	);
}

async function seedMembers(emails: string[]): Promise<void> {
	for (const email of emails) {
		await env.DB.prepare(
			`INSERT INTO founding_members (email, source, locale) VALUES (?, 'home', 'en')`,
		)
			.bind(email)
			.run();
	}
}

async function recipientStatuses(campaignId: number): Promise<Record<string, string>> {
	const rows = await env.DB.prepare(
		`SELECT email, status FROM mail_campaign_recipients WHERE campaign_id = ? ORDER BY email`,
	)
		.bind(campaignId)
		.all<{ email: string; status: string }>();
	return Object.fromEntries((rows.results ?? []).map((row) => [row.email, row.status]));
}

async function createAndRead(body: unknown): Promise<{ id: number; [key: string]: unknown }> {
	const response = await createCampaign(body);
	expect(response.status).toBe(201);
	const data = (await response.json()) as { campaign: { id: number; [key: string]: unknown } };
	return data.campaign;
}

beforeEach(async () => {
	await env.DB.prepare('DELETE FROM mail_campaign_recipients').run();
	await env.DB.prepare('DELETE FROM mail_campaigns').run();
	await env.DB.prepare('DELETE FROM mail_unsubscribes').run();
	await env.DB.prepare('DELETE FROM founding_members').run();
	outbox = [];
	failFor = new Set<string>();
});

describe('moderation access', () => {
	it('rejects campaign requests without the moderator code', async () => {
		expect((await listCampaigns()).status).toBe(401);
		expect((await listCampaigns('wrong')).status).toBe(401);
		expect((await createCampaign({ subject: 'Hi', body: 'Hello' }, null)).status).toBe(401);
		const denied = await dispatch(
			new IncomingRequest(`${API}/api/mail/campaigns/1/send`, { method: 'POST' }),
		);
		expect(denied.status).toBe(401);
	});

	it('lists campaigns with the configured sender', async () => {
		const response = await listCampaigns(ADMIN_CODE);
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			ok: true,
			configured: true,
			from: 'TheoCompass <updates@theocompass.com>',
			replyTo: 'theocompass.project@gmail.com',
			campaigns: [],
		});
	});
});

describe('POST /api/mail/campaigns', () => {
	it('snapshots the current founders and skips unsubscribed addresses', async () => {
		await seedMembers(['ada@example.com', 'grace@example.com', 'linus@example.com']);
		await env.DB.prepare(`INSERT INTO mail_unsubscribes (email) VALUES ('grace@example.com')`).run();

		const campaign = await createAndRead({
			subject: '  Sources are here  ',
			body: '  First paragraph.\n\nSecond paragraph.  ',
		});
		expect(campaign.subject).toBe('Sources are here');
		expect(campaign.total).toBe(2);
		expect(campaign.pending).toBe(2);
		expect(campaign.status).toBe('active');
		expect(campaign.remaining).toBe(2);
		expect(await recipientStatuses(campaign.id)).toEqual({
			'ada@example.com': 'pending',
			'linus@example.com': 'pending',
		});

		// A founder added after the snapshot does not join an existing campaign.
		await seedMembers(['new@example.com']);
		const again = await listCampaigns(ADMIN_CODE);
		const data = (await again.json()) as { campaigns: Array<{ total: number }> };
		expect(data.campaigns[0].total).toBe(2);
	});

	it('rejects missing or malformed fields', async () => {
		expect((await createCampaign({ subject: '', body: 'Hello' })).status).toBe(400);
		expect((await createCampaign({ subject: 'Hi', body: '   ' })).status).toBe(400);
		expect((await createCampaign({ subject: 'Hi\nthere', body: 'Hello' })).status).toBe(400);
		expect((await createCampaign({ subject: 'Hi', body: 'Hello' })).status).toBe(201);
		const bad = await dispatch(
			new IncomingRequest(`${API}/api/mail/campaigns`, {
				method: 'POST',
				headers: adminHeaders({ 'Content-Type': 'application/json' }),
				body: '{not json',
			}),
		);
		expect(bad.status).toBe(400);
	});
});

describe('POST /api/mail/campaigns/:id/send', () => {
	it('sends one personalised email per founder with unsubscribe headers, then completes', async () => {
		await seedMembers(['ada@example.com', 'grace@example.com']);
		const campaign = await createAndRead({
			subject: 'Sources have landed',
			body: 'Hello founders,\n\nSources are live. Read more at https://theocompass.com.\n\nThank you for being here.',
		});

		const response = await sendCampaign(campaign.id);
		expect(response.status).toBe(200);
		const data = (await response.json()) as {
			ok: boolean;
			done: boolean;
			batch: { attempted: number; sent: number; failed: number };
			campaign: { sent: number; status: string; remaining: number; completedAt: string | null };
		};
		expect(data.ok).toBe(true);
		expect(data.done).toBe(true);
		expect(data.batch).toEqual({ attempted: 2, sent: 2, failed: 0 });
		expect(data.campaign).toMatchObject({ sent: 2, status: 'completed', remaining: 0 });
		expect(data.campaign.completedAt).toBeTruthy();

		expect(outbox.map((mail) => mail.to)).toEqual(['ada@example.com', 'grace@example.com']);
		const mail = outbox[0];
		expect(mail.from).toBe('TheoCompass <updates@theocompass.com>');
		expect(mail.replyTo).toBe('theocompass.project@gmail.com');
		expect(mail.subject).toBe('Sources have landed');
		expect(mail.text).toContain('Hello founders,');
		expect(mail.text).toContain('Thank you for being here.');
		const link = mail.text?.match(/^Unsubscribe: (\S+)$/m)?.[1];
		expect(link).toMatch(/^https:\/\/example\.com\/unsubscribe\?c=\d+&m=\d+&t=[0-9a-f]{64}$/);
		expect(mail.html).toContain('href="https://theocompass.com"');
		expect(mail.html).toContain(`href="${(link as string).replace(/&/g, '&amp;')}"`);
		expect(mail.headers).toEqual({
			'List-Unsubscribe': `<${link}>`,
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
		});
		// Each founder gets their own signed link.
		expect(outbox[1].text).not.toBe(mail.text);
		expect(await recipientStatuses(campaign.id)).toEqual({
			'ada@example.com': 'sent',
			'grace@example.com': 'sent',
		});

		// A repeated send is a no-op: nothing goes out twice.
		const repeat = await sendCampaign(campaign.id);
		const repeatData = (await repeat.json()) as { done: boolean; batch: { attempted: number } };
		expect(repeatData.done).toBe(true);
		expect(repeatData.batch.attempted).toBe(0);
		expect(outbox).toHaveLength(2);
	});

	it('sends in batches and resumes where it left off', async () => {
		await seedMembers(['a@example.com', 'b@example.com', 'c@example.com']);
		const campaign = await createAndRead({ subject: 'Update', body: 'Hello.' });

		const first = (await (await sendCampaign(campaign.id, { limit: 2 })).json()) as {
			done: boolean;
			batch: { attempted: number; sent: number };
			campaign: { sent: number; pending: number; status: string };
		};
		expect(first.done).toBe(false);
		expect(first.batch).toMatchObject({ attempted: 2, sent: 2 });
		expect(first.campaign).toMatchObject({ sent: 2, pending: 1, status: 'active' });
		expect(outbox.map((mail) => mail.to)).toEqual(['a@example.com', 'b@example.com']);

		const second = (await (await sendCampaign(campaign.id)).json()) as {
			done: boolean;
			campaign: { sent: number; status: string };
		};
		expect(second.done).toBe(true);
		expect(second.campaign).toMatchObject({ sent: 3, status: 'completed' });
		expect(outbox.map((mail) => mail.to)).toEqual(['a@example.com', 'b@example.com', 'c@example.com']);
	});

	it('records a failed delivery, keeps sending, and retries only the failures', async () => {
		await seedMembers(['a@example.com', 'b@example.com', 'c@example.com']);
		failFor.add('b@example.com');
		const campaign = await createAndRead({ subject: 'Update', body: 'Hello.' });

		const first = (await (await sendCampaign(campaign.id)).json()) as {
			done: boolean;
			batch: { attempted: number; sent: number; failed: number };
			campaign: { sent: number; failed: number; pending: number; status: string };
		};
		expect(first.batch).toEqual({ attempted: 3, sent: 2, failed: 1 });
		expect(first.done).toBe(true);
		expect(first.campaign).toMatchObject({ sent: 2, failed: 1, pending: 0 });

		const detail = await dispatch(
			new IncomingRequest(`${API}/api/mail/campaigns/${campaign.id}`, {
				headers: adminHeaders(),
			}),
		);
		expect(detail.status).toBe(200);
		const detailData = (await detail.json()) as {
			failures: Array<{ email: string; error: string; attempts: number }>;
		};
		expect(detailData.failures).toEqual([
			expect.objectContaining({ email: 'b@example.com', error: 'boom: mailbox unavailable', attempts: 1 }),
		]);
		expect(await recipientStatuses(campaign.id)).toEqual({
			'a@example.com': 'sent',
			'b@example.com': 'failed',
			'c@example.com': 'sent',
		});

		failFor.delete('b@example.com');
		const retry = await retryCampaign(campaign.id);
		const retryData = (await retry.json()) as {
			retried: number;
			campaign: { pending: number; failed: number; status: string };
		};
		expect(retry.status).toBe(200);
		expect(retryData.retried).toBe(1);
		expect(retryData.campaign).toMatchObject({ pending: 1, failed: 0, status: 'active' });

		const again = (await (await sendCampaign(campaign.id)).json()) as {
			done: boolean;
			batch: { attempted: number; sent: number; failed: number };
			campaign: { sent: number; failed: number; status: string };
		};
		expect(again.done).toBe(true);
		expect(again.batch).toEqual({ attempted: 1, sent: 1, failed: 0 });
		expect(again.campaign).toMatchObject({ sent: 3, failed: 0, status: 'completed' });
		expect(outbox.map((mail) => mail.to)).toEqual(['a@example.com', 'c@example.com', 'b@example.com']);
	});

	it('refuses to send when the broadcast binding is missing and leaves recipients pending', async () => {
		await seedMembers(['a@example.com']);
		const campaign = await createAndRead({ subject: 'Update', body: 'Hello.' });

		const response = await sendCampaign(campaign.id, undefined, { BROADCAST_EMAIL: undefined });
		expect(response.status).toBe(503);
		expect(await recipientStatuses(campaign.id)).toEqual({ 'a@example.com': 'pending' });
		expect(outbox).toHaveLength(0);
	});

	it('returns 404 for an unknown campaign', async () => {
		expect((await sendCampaign(999)).status).toBe(404);
		expect((await retryCampaign(999)).status).toBe(404);
	});
});

describe('unsubscribe links', () => {
	it('shows a confirmation page, then opts the address out and excludes it from future campaigns', async () => {
		await seedMembers(['ada@example.com', 'grace@example.com']);
		const campaign = await createAndRead({ subject: 'Update', body: 'Hello.' });
		await sendCampaign(campaign.id);
		const link = outbox[0].text?.match(/^Unsubscribe: (\S+)$/m)?.[1];
		expect(link).toBeTruthy();

		const confirm = await dispatch(new IncomingRequest(link as string));
		expect(confirm.status).toBe(200);
		expect(confirm.headers.get('Content-Type')).toContain('text/html');
		const page = await confirm.text();
		expect(page).toContain('Unsubscribe from TheoCompass updates?');
		expect(page).toContain('ada@example.com');
		// Nothing is written until the visitor confirms.
		expect(await recipientStatuses(campaign.id)).toEqual({
			'ada@example.com': 'sent',
			'grace@example.com': 'sent',
		});

		const params = new URL(link as string).searchParams;
		const submit = await dispatch(
			new IncomingRequest(`${API}/unsubscribe`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({
					c: params.get('c') ?? '',
					m: params.get('m') ?? '',
					t: params.get('t') ?? '',
				}).toString(),
			}),
		);
		expect(submit.status).toBe(200);
		expect(await submit.text()).toContain("You've been unsubscribed");
		const unsubscribed = await env.DB.prepare('SELECT email FROM mail_unsubscribes').all<{ email: string }>();
		expect((unsubscribed.results ?? []).map((row) => row.email)).toEqual(['ada@example.com']);

		const next = await createAndRead({ subject: 'Next', body: 'Hello again.' });
		expect(next.total).toBe(1);
		expect(await recipientStatuses(next.id)).toEqual({ 'grace@example.com': 'pending' });

		const again = await dispatch(new IncomingRequest(link as string));
		expect(again.status).toBe(200);
		expect(await again.text()).toContain("already unsubscribed");
	});

	it('supports one-click POST to the List-Unsubscribe URL and flips pending rows', async () => {
		await seedMembers(['ada@example.com', 'grace@example.com']);
		const campaign = await createAndRead({ subject: 'Update', body: 'Hello.' });
		await sendCampaign(campaign.id, { limit: 1 });
		const pendingCampaign = await createAndRead({ subject: 'Second', body: 'More news.' });
		expect(pendingCampaign.total).toBe(2);

		expect(outbox.map((mail) => mail.to)).toEqual(['ada@example.com']);
		const link = outbox[0].text?.match(/^Unsubscribe: (\S+)$/m)?.[1];
		expect(link).toBeTruthy();

		// The first batch only mailed ada; her unsubscribe must also flip her
		// still-pending row in the second campaign.
		const oneClick = await dispatch(
			new IncomingRequest(link as string, {
				method: 'POST',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: 'List-Unsubscribe=One-Click',
			}),
		);
		expect(oneClick.status).toBe(200);
		expect(await oneClick.text()).toContain("You've been unsubscribed");
		expect(await recipientStatuses(pendingCampaign.id)).toEqual({
			'ada@example.com': 'unsubscribed',
			'grace@example.com': 'pending',
		});
	});

	it('rejects a missing, malformed, or tampered token', async () => {
		await seedMembers(['ada@example.com']);
		const campaign = await createAndRead({ subject: 'Update', body: 'Hello.' });
		await sendCampaign(campaign.id);
		const link = new URL(outbox[0].text?.match(/^Unsubscribe: (\S+)$/m)?.[1] as string);

		for (const bad of [
			`${API}/unsubscribe`,
			`${API}/unsubscribe?c=${link.searchParams.get('c')}&m=${link.searchParams.get('m')}&t=short`,
			`${API}/unsubscribe?c=${link.searchParams.get('c')}&m=${link.searchParams.get('m')}&t=${'0'.repeat(64)}`,
			`${API}/unsubscribe?c=${link.searchParams.get('c')}&m=999&t=${link.searchParams.get('t')}`,
		]) {
			const response = await dispatch(new IncomingRequest(bad));
			expect(response.status).toBe(400);
		}
		const rows = await env.DB.prepare('SELECT COUNT(*) AS count FROM mail_unsubscribes').first<{ count: number }>();
		expect(rows?.count).toBe(0);
	});
});

describe('email rendering', () => {
	it('escapes HTML, turns paragraphs and line breaks into markup, and links URLs', () => {
		const html = renderEmailHtml(
			'Hello <script>alert(1)</script>\nsecond line\n\nSee https://theocompass.com/sources.',
			'https://example.com/unsubscribe?c=1&m=2&t=abc',
		);
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;<br>second line');
		expect(html).toContain('href="https://theocompass.com/sources"');
		expect(html).toContain('https://theocompass.com/sources</a>.');
		expect(html).toContain('href="https://example.com/unsubscribe?c=1&amp;m=2&amp;t=abc"');
		expect(html.match(/<p /g)?.length).toBeGreaterThanOrEqual(3);
	});

	it('appends the unsubscribe footer to the plain-text version', () => {
		const text = renderEmailText('Hello.\n\nBye.', 'https://example.com/unsubscribe?c=1&m=2&t=abc');
		expect(text).toContain('Hello.\n\nBye.');
		expect(text).toContain('founding member');
		expect(text).toContain('Unsubscribe: https://example.com/unsubscribe?c=1&m=2&t=abc');
	});
});
