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

function patch(path: string, body: unknown): Request {
  return adminRequest(path, { method: 'PATCH', body: JSON.stringify(body) });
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
  };
};

function matrix(a: AxisMap, b: AxisMap): unknown {
  return { options: { [OPTION]: a, [OTHER_OPTION]: b } };
}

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

describe('PATCH /api/admin/questions/:id/scoring (matrix)', () => {
  it('writes every option in one request and reflects both rows in D1', async () => {
    const response = await dispatch(
      patch(`/api/admin/questions/${QUESTION}/scoring`, matrix(vector(5), vector(6))),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      record: { options: Array<{ answer_id: string; scoring: Record<string, number | null> }> };
      errors: unknown[];
    };
    expect(body.ok).toBe(true);
    expect(body.errors).toEqual([]);
    expect(body.record.options).toHaveLength(2);

    expect((await storedScoring(OPTION))?.theol_cons_lib).toBe(15);
    expect((await storedScoring(OTHER_OPTION))?.theol_cons_lib).toBe(16);
    expect((await storedScoring(OTHER_OPTION))?.intellect_exper).toBe(27);
  });

  it('rejects one out-of-range cell with 422 and writes nothing at all', async () => {
    const beforeA = await storedScoring(OPTION);
    const beforeB = await storedScoring(OTHER_OPTION);
    const response = await dispatch(
      patch(
        `/api/admin/questions/${QUESTION}/scoring`,
        matrix({ ...vector(5), super_nat: 101 }, vector(6)),
      ),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      ok: boolean;
      errors: Array<{ row: number; column: string; rule: string; message: string }>;
    };
    expect(body.ok).toBe(false);
    const finding = body.errors.find((entry) => entry.column === 'super_nat');
    expect(finding?.rule).toBe('axis_range');
    expect(finding?.row).toBe(1);
    expect(finding?.message).toContain('Super_Nat');

    expect(await storedScoring(OPTION)).toEqual(beforeA);
    expect(await storedScoring(OTHER_OPTION)).toEqual(beforeB);
  });

  it('rejects an empty cell with 422', async () => {
    const incomplete: AxisMap = { ...vector(5) };
    delete (incomplete as Record<string, unknown>).super_nat;
    const response = await dispatch(
      patch(`/api/admin/questions/${QUESTION}/scoring`, matrix(incomplete, vector(6))),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      errors: Array<{ column: string; rule: string; message: string }>;
    };
    const finding = body.errors.find((entry) => entry.column === 'super_nat');
    expect(finding?.rule).toBe('axis_numeric');
    expect(finding?.message).toContain('Super_Nat');
  });

  it('rejects a matrix that omits an existing option and names it', async () => {
    const beforeB = await storedScoring(OTHER_OPTION);
    const response = await dispatch(
      patch(`/api/admin/questions/${QUESTION}/scoring`, { options: { [OPTION]: vector(5) } }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      errors: Array<{ column: string; rule: string; message: string }>;
    };
    const finding = body.errors.find((entry) => entry.rule === 'scoring_option_missing');
    expect(finding?.column).toBe(OTHER_OPTION);
    expect(finding?.message).toContain(OTHER_OPTION);
    expect(await storedScoring(OTHER_OPTION)).toEqual(beforeB);
  });

  it('round-trips N/A through GET', async () => {
    const response = await dispatch(
      patch(
        `/api/admin/questions/${QUESTION}/scoring`,
        matrix({ ...vector(5), super_nat: 'N/A' }, vector(6)),
      ),
    );
    expect(response.status).toBe(200);
    const stored = await storedScoring(OPTION);
    expect(stored?.super_nat).toBeNull();

    const detail = (await (
      await dispatch(adminRequest(`/api/admin/questions/${QUESTION}`))
    ).json()) as DetailBody;
    const option = detail.record.options.find((entry) => entry.id === OPTION);
    expect(option?.scoring?.Super_Nat).toBeNull();
    expect(option?.scoring?.Theol_Cons_Lib).toBe(15);
  });

  it('returns 401 without X-Admin-Code', async () => {
    const request = new IncomingRequest(`${API}/api/admin/questions/${QUESTION}/scoring`, {
      method: 'PATCH',
      body: JSON.stringify(matrix(vector(5), vector(6))),
      headers: { 'Content-Type': 'application/json' },
    });
    const response = await dispatch(request);
    expect(response.status).toBe(401);
  });
});
