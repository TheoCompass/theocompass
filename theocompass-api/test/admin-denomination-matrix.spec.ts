import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';
const ADMIN_CODE = 'mod';

const Q_GOD = 'GOD_01';
const Q_CHR = 'CHR_19';
const Q_BAP = 'BAP_01';
const D_BAPTIST = 'DENOM_001';
const D_METHODIST = 'DENOM_002';
const D_INACTIVE = 'DENOM_003';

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

function patch(path: string, body: unknown): Request {
  return adminRequest(path, { method: 'PATCH', body: JSON.stringify(body) });
}

interface CellError {
  denomination_id: string;
  question_id: string;
  rule: string;
  message: string;
}

async function ensureSchema(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denominations (id TEXT PRIMARY KEY, name TEXT, family TEXT, founded_year TEXT, region_origin TEXT, description TEXT, is_active INTEGER, est_members_global REAL)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, category_code TEXT, priority_score REAL, full_text TEXT, include_quick INTEGER, display_order_quick REAL, include_standard INTEGER, display_order_standard REAL, include_deep INTEGER, display_order_deep REAL)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS answer_options (id TEXT PRIMARY KEY, question_id TEXT, answer_text TEXT, theological_label TEXT, description TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denomination_answers (denomination_id TEXT, question_id TEXT, certainty TEXT, tolerance TEXT, PRIMARY KEY (denomination_id, question_id))'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT)'
    ),
  ]);
}

async function seedReferenceData(): Promise<void> {
  const statements = [
    env.DB.prepare(
      "INSERT INTO denominations (id, name, family, is_active) VALUES ('DENOM_001', 'First Baptist', 'Baptist', 1)",
    ),
    env.DB.prepare(
      "INSERT INTO denominations (id, name, family, is_active) VALUES ('DENOM_002', 'First Methodist', 'Methodist', 1)",
    ),
    env.DB.prepare(
      "INSERT INTO denominations (id, name, family, is_active) VALUES ('DENOM_003', 'Retired Synod', 'Baptist', 0)",
    ),
    env.DB.prepare(
      "INSERT INTO questions (id, category_code, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep) VALUES ('GOD_01', 'GOD', 'Does God exist?', 1, 1, 1, 1, 1, 1)",
    ),
    env.DB.prepare(
      "INSERT INTO questions (id, category_code, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep) VALUES ('CHR_19', 'CHR', 'Who is Christ?', 1, 2, 1, 2, 1, 2)",
    ),
    env.DB.prepare(
      "INSERT INTO questions (id, category_code, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep) VALUES ('BAP_01', 'BAP', 'Who may be baptised?', 0, NULL, 1, 1, 1, 1)",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('GOD_01_A01', 'GOD_01', 'Yes, the triune God')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('GOD_01_A02', 'GOD_01', 'No')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('CHR_19_A01', 'CHR_19', 'Fully God and fully man')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('CHR_19_A02', 'CHR_19', 'A created being')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('BAP_01_A01', 'BAP_01', 'Believers only')",
    ),
    env.DB.prepare(
      "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES ('DENOM_001', 'GOD_01', 'Certain', 'Charitable')",
    ),
    env.DB.prepare(
      "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_001', 'GOD_01', 'Yes, the triune God')",
    ),
    env.DB.prepare(
      "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES ('DENOM_001', 'CHR_19', 'Pretty Sure', 'Discerning')",
    ),
    env.DB.prepare(
      "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_001', 'CHR_19', 'Removed option')",
    ),
    env.DB.prepare(
      "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES ('DENOM_002', 'CHR_19', 'Leaning', 'Charitable')",
    ),
  ];
  await env.DB.batch(statements);
}

async function clearTables(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM denomination_selected_options'),
    env.DB.prepare('DELETE FROM denomination_answers'),
    env.DB.prepare('DELETE FROM answer_options'),
    env.DB.prepare('DELETE FROM questions'),
    env.DB.prepare('DELETE FROM denominations'),
  ]);
}

async function selectedTexts(denominationId: string, questionId: string): Promise<string[]> {
  const result = await env.DB.prepare(
    'SELECT answer_text FROM denomination_selected_options WHERE denomination_id = ? AND question_id = ? ORDER BY answer_text',
  )
    .bind(denominationId, questionId)
    .all<{ answer_text: string }>();
  return (result.results ?? []).map((row) => row.answer_text);
}

async function answerRow(
  denominationId: string,
  questionId: string,
): Promise<{ certainty: string; tolerance: string } | null> {
  const result = await env.DB.prepare(
    'SELECT certainty, tolerance FROM denomination_answers WHERE denomination_id = ? AND question_id = ?',
  )
    .bind(denominationId, questionId)
    .first<{ certainty: string; tolerance: string }>();
  return result ?? null;
}

beforeEach(async () => {
  await ensureSchema();
  await clearTables();
  await seedReferenceData();
});

describe('GET /api/admin/denominations/matrix', () => {
  it('filters rows and columns server-side and flags an unmatched cell', async () => {
    const response = await dispatch(adminRequest('/api/admin/denominations/matrix?mode=quick&active=1'));
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      ok: boolean;
      rows: Array<{ id: string }>;
      columns: Array<{ id: string }>;
      cells: Array<{ denomination_id: string; question_id: string; option_id: string | null; matched: boolean }>;
      warnings: CellError[];
    };
    expect(payload.ok).toBe(true);
    expect(payload.rows.map((row) => row.id)).toEqual([D_BAPTIST, D_METHODIST]);
    expect(payload.columns.map((column) => column.id)).toEqual([Q_GOD, Q_CHR]);
    const baptistGod = payload.cells.find(
      (cell) => cell.denomination_id === D_BAPTIST && cell.question_id === Q_GOD,
    );
    expect(baptistGod?.option_id).toBe('GOD_01_A01');
    expect(baptistGod?.matched).toBe(true);
    const stale = payload.cells.find(
      (cell) => cell.denomination_id === D_BAPTIST && cell.question_id === Q_CHR,
    );
    expect(stale?.matched).toBe(false);
    expect(payload.warnings).toHaveLength(1);
    expect(payload.warnings[0].rule).toBe('matrix_unmatched_answer');
  });

  it('narrows to one denomination and returns the facet lists', async () => {
    const response = await dispatch(
      adminRequest('/api/admin/denominations/matrix?mode=quick&active=0&denomination=DENOM_002'),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      filter: { denomination: string };
      rows: Array<{ id: string }>;
      families: string[];
      categories: string[];
    };
    expect(payload.filter.denomination).toBe('DENOM_002');
    expect(payload.rows.map((row) => row.id)).toEqual([D_METHODIST]);
    expect(payload.families).toEqual(['Baptist', 'Methodist']);
    expect(payload.categories).toEqual(['BAP', 'CHR', 'GOD']);
  });

  it('rejects an unknown mode', async () => {
    const response = await dispatch(adminRequest('/api/admin/denominations/matrix?mode=rare'));
    expect(response.status).toBe(400);
  });

  it('requires the admin code', async () => {
    const response = await dispatch(new IncomingRequest(`${API}/api/admin/denominations/matrix`, {}));
    expect(response.status).toBe(401);
  });
});

describe('PATCH /api/admin/denominations/matrix', () => {
  it('writes three cells across two denominations from the option ids alone', async () => {
    const response = await dispatch(
      patch('/api/admin/denominations/matrix', {
        changes: [
          {
            denomination_id: D_BAPTIST,
            question_id: Q_GOD,
            option_id: 'GOD_01_A02',
            certainty: 'Certain',
            tolerance: 'Opposed',
            answer_text: 'forged client text',
          },
          {
            denomination_id: D_BAPTIST,
            question_id: Q_CHR,
            option_id: 'CHR_19_A01',
            certainty: 'Pretty Sure',
            tolerance: 'Discerning',
          },
          {
            denomination_id: D_METHODIST,
            question_id: Q_GOD,
            option_id: 'GOD_01_A01',
            certainty: 'Leaning',
            tolerance: 'Charitable',
          },
        ],
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { ok: boolean; updated: number };
    expect(payload.ok).toBe(true);
    expect(payload.updated).toBe(3);

    expect(await selectedTexts(D_BAPTIST, Q_GOD)).toEqual(['No']);
    expect(await selectedTexts(D_BAPTIST, Q_CHR)).toEqual(['Fully God and fully man']);
    expect(await selectedTexts(D_METHODIST, Q_GOD)).toEqual(['Yes, the triune God']);
    expect(await answerRow(D_BAPTIST, Q_GOD)).toEqual({ certainty: 'Certain', tolerance: 'Opposed' });
    expect(await answerRow(D_METHODIST, Q_GOD)).toEqual({
      certainty: 'Leaning',
      tolerance: 'Charitable',
    });
  });

  it('rejects an option id that belongs to another question and writes nothing', async () => {
    const before = await answerRow(D_BAPTIST, Q_GOD);
    const response = await dispatch(
      patch('/api/admin/denominations/matrix', {
        changes: [
          {
            denomination_id: D_BAPTIST,
            question_id: Q_GOD,
            option_id: 'CHR_19_A01',
            certainty: 'Certain',
            tolerance: 'Charitable',
          },
        ],
      }),
    );
    expect(response.status).toBe(422);
    const payload = (await response.json()) as { ok: boolean; errors: CellError[] };
    expect(payload.ok).toBe(false);
    expect(payload.errors).toHaveLength(1);
    expect(payload.errors[0].rule).toBe('matrix_option_mismatch');
    expect(payload.errors[0].denomination_id).toBe(D_BAPTIST);
    expect(payload.errors[0].question_id).toBe(Q_GOD);
    expect(payload.errors[0].message).toContain('CHR_19_A01');
    expect(await answerRow(D_BAPTIST, Q_GOD)).toEqual(before);
  });

  it('rejects an unknown certainty and writes nothing', async () => {
    const response = await dispatch(
      patch('/api/admin/denominations/matrix', {
        changes: [
          {
            denomination_id: D_BAPTIST,
            question_id: Q_GOD,
            option_id: 'GOD_01_A01',
            certainty: 'Absolutely',
            tolerance: 'Charitable',
          },
        ],
      }),
    );
    expect(response.status).toBe(422);
    const payload = (await response.json()) as { errors: CellError[] };
    expect(payload.errors.map((error) => error.rule)).toContain('matrix_certainty');
    expect(await answerRow(D_BAPTIST, Q_GOD)).toEqual({ certainty: 'Certain', tolerance: 'Charitable' });
  });

  it('rejects a cell outside the submitted filter', async () => {
    const response = await dispatch(
      patch('/api/admin/denominations/matrix', {
        filter: { mode: 'quick', category: 'CHR', active: 1 },
        changes: [
          {
            denomination_id: D_BAPTIST,
            question_id: Q_GOD,
            option_id: 'GOD_01_A01',
            certainty: 'Certain',
            tolerance: 'Charitable',
          },
        ],
      }),
    );
    expect(response.status).toBe(422);
    const payload = (await response.json()) as { errors: CellError[] };
    expect(payload.errors).toHaveLength(1);
    expect(payload.errors[0].rule).toBe('matrix_cell_outside_filter');
  });

  it('reports unmatched cells it did not touch as warnings', async () => {
    const response = await dispatch(
      patch('/api/admin/denominations/matrix', {
        changes: [
          {
            denomination_id: D_METHODIST,
            question_id: Q_CHR,
            option_id: 'CHR_19_A02',
            certainty: 'Leaning',
            tolerance: 'Charitable',
          },
        ],
        filter: { mode: 'quick', active: 1 },
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { warnings: CellError[] };
    expect(payload.warnings).toHaveLength(1);
    expect(payload.warnings[0].denomination_id).toBe(D_BAPTIST);
    expect(payload.warnings[0].question_id).toBe(Q_CHR);
  });

  it('requires the admin code', async () => {
    const response = await dispatch(
      new IncomingRequest(`${API}/api/admin/denominations/matrix`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changes: [] }),
      }),
    );
    expect(response.status).toBe(401);
  });
});
