import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';

const D_ACTIVE = 'DENOM_001';
const D_HISTORIC = 'DENOM_002';

async function dispatch(request: Request): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function get(path: string): Request {
  return new IncomingRequest(`${API}${path}`);
}

interface Envelope {
  ok: boolean;
  denomination?: Record<string, unknown>;
  denominations?: Array<Record<string, unknown>>;
}

async function ensureSchema(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denominations (id TEXT PRIMARY KEY, name TEXT, family TEXT, founded_year TEXT, region_origin TEXT, description TEXT, is_active INTEGER, est_members_global REAL)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, category_code TEXT, full_text TEXT)'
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
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS source_refs (id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL, field_name TEXT, citation_text TEXT NOT NULL, url TEXT, retrieved_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)'
    ),
  ]);
}

async function seed(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO denominations (id, name, family, region_origin, founded_year, description, is_active, est_members_global) VALUES (?, 'First Baptist', 'Baptist', 'England', 'c. 1609 AD', ?, 1, 100000000)",
    ).bind(
      D_ACTIVE,
      'A congregation gathered by covenant, holding that baptism is for believers who can profess their faith. '.repeat(3),
    ),
    env.DB.prepare(
      "INSERT INTO denominations (id, name, family, is_active) VALUES (?, 'Retired Synod', 'Baptist', 0)",
    ).bind(D_HISTORIC),
    env.DB.prepare(
      "INSERT INTO questions (id, category_code, full_text) VALUES ('GOD_01', 'GOD', 'What is God like?')",
    ),
    env.DB.prepare(
      "INSERT INTO questions (id, category_code, full_text) VALUES ('CHR_01', 'CHR', 'What is the Church?')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES ('GOD_01_A01', 'GOD_01', 'One God in three persons', 'Trinitarianism', 'God is one being in three co-equal and co-eternal persons.')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('GOD_01_A02', 'GOD_01', 'One God who plays three roles')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('CHR_01_A01', 'CHR_01', 'A visible institution')",
    ),
    env.DB.prepare(
      "INSERT INTO answer_options (id, question_id, answer_text) VALUES ('CHR_01_A02', 'CHR_01', 'A gathered congregation')",
    ),
    env.DB.prepare(
      "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, 'GOD_01', 'Certain', 'Discerning')",
    ).bind(D_ACTIVE),
    env.DB.prepare(
      "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, 'CHR_01', 'Pretty Sure', 'Charitable')",
    ).bind(D_ACTIVE),
    env.DB.prepare(
      "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, 'GOD_01', 'One God in three persons')",
    ).bind(D_ACTIVE),
    env.DB.prepare(
      "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES (?, 'CHR_01', 'A visible institution, A gathered congregation')",
    ).bind(D_ACTIVE),
    env.DB.prepare(
      "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at) VALUES ('denomination_answers', ?, 'answer', 'The Baptist Faith and Message', 'https://example.com/bfm', '2026-12-01')",
    ).bind(`${D_ACTIVE}|GOD_01`),
  ]);
}

beforeEach(async () => {
  await ensureSchema();
  await seed();
});

describe('GET /api/denominations', () => {
  it('lists every tradition, historic ones included, with a short description', async () => {
    const response = await dispatch(get('/api/denominations'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');

    const body = (await response.json()) as Envelope;
    expect(body.ok).toBe(true);
    expect(body.denominations).toHaveLength(2);

    const rows = body.denominations ?? [];
    expect(rows.map((row) => row.id)).toEqual([D_ACTIVE, D_HISTORIC]);
    const active = rows[0]!;
    expect(Object.keys(active).sort()).toEqual(
      ['family', 'founded_year', 'id', 'is_active', 'name', 'region_origin', 'short_description'],
    );
    expect(active.is_active).toBe(1);
    expect(active.founded_year).toBe('c. 1609 AD');
    expect(String(active.short_description).length).toBeLessThanOrEqual(221);
    expect(String(active.short_description).endsWith('…')).toBe(true);
    expect(rows[1]!.is_active).toBe(0);
  });

  it('never leaks a scoring or axis key', async () => {
    const response = await dispatch(get('/api/denominations'));
    const text = await response.text();
    expect(text).not.toMatch(/theol_cons|social_cons|super_nat|answer_scoring|hidden_dimensions/i);
  });
});

describe('GET /api/denominations/:id', () => {
  it('returns the record, its stances and the citations attached to a stance', async () => {
    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');

    const body = (await response.json()) as Envelope;
    const denomination = body.denomination ?? {};
    expect(Object.keys(denomination).sort()).toEqual(
      [
        'categories',
        'description',
        'est_members_global',
        'family',
        'founded_year',
        'id',
        'is_active',
        'name',
        'record_sources',
        'region_origin',
        'stances',
      ],
    );

    expect(denomination.founded_year).toBe('c. 1609 AD');

    const stances = denomination.stances as Array<Record<string, unknown>>;
    expect(stances).toHaveLength(2);
    for (const stance of stances) {
      expect(Object.keys(stance).sort()).toEqual([
        'answer_descriptions',
        'answer_labels',
        'answer_option_ids',
        'answer_parts',
        'answer_text',
        'category_code',
        'certainty',
        'importance',
        'option_sources',
        'question_id',
        'question_sources',
        'question_text',
        'silence_type',
        'sources',
      ]);
      expect(stance).not.toHaveProperty('tolerance');
      expect(Object.keys(stance.sources as object).sort()).toEqual(['answer']);
    }

    const god = stances.find((stance) => stance.question_id === 'GOD_01')!;
    expect(god.answer_text).toBe('One God in three persons');
    expect(god.answer_parts).toEqual(['One God in three persons']);
    expect(god.answer_labels).toEqual(['Trinitarianism']);
    expect(god.answer_descriptions).toEqual([
      'God is one being in three co-equal and co-eternal persons.',
    ]);
    expect(god.certainty).toBe('Certain');
    expect(god.importance).toBe(2);
    expect(god.silence_type).toBeNull();
    expect(god.sources).toEqual({
      answer: [
        {
          citation_text: 'The Baptist Faith and Message',
          description: '',
          url: 'https://example.com/bfm',
          retrieved_at: '2026-12-01',
          is_inferred: false,
          source_strength: 'secondary',
        },
      ],
    });

    const church = stances.find((stance) => stance.question_id === 'CHR_01')!;
    expect(church.answer_text).toBe('A visible institution, A gathered congregation');
    expect(church.answer_parts).toEqual([
      'A visible institution',
      'A gathered congregation',
    ]);
    expect(church.answer_labels).toEqual(['', '']);
    expect(church.answer_descriptions).toEqual(['', '']);
    expect(church.importance).toBe(3);
    expect(church.sources).toEqual({ answer: [] });

    const categories = denomination.categories as Array<{ code: string; label: string }>;
    expect(categories.map((category) => category.code)).toEqual(['GOD', 'CHR']);
    expect(categories[0]!.label).toBe('The Nature of God, Christ, & the Holy Spirit');
  });

  it('returns no scoring or axis key anywhere in the payload', async () => {
    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    const text = await response.text();
    expect(text).not.toMatch(/theol_cons|social_cons|counter_pro|super_nat|answer_scoring|hidden_dimensions/i);
  });

  it('serves a historic tradition by direct id', async () => {
    const response = await dispatch(get(`/api/denominations/${D_HISTORIC}`));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Envelope;
    expect(body.denomination?.is_active).toBe(0);
    expect(body.denomination?.stances).toEqual([]);
  });

  it('answers 404 for an unknown id', async () => {
    const response = await dispatch(get('/api/denominations/NOPE_999'));
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
  });

  it('keeps only answer citations: legacy certainty/tolerance rows are not shown as answer sources', async () => {
    await env.DB.batch([
      env.DB
        .prepare(
          "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at) VALUES ('denomination_answers', ?, 'certainty', 'A certainty note', '', null)",
        )
        .bind(`${D_ACTIVE}|GOD_01`),
      env.DB
        .prepare(
          "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at) VALUES ('denomination_answers', ?, 'tolerance', 'An importance note', '', '')",
        )
        .bind(`${D_ACTIVE}|GOD_01`),
      env.DB
        .prepare(
          "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at) VALUES ('denomination_answers', ?, 'mystery', 'An unknown field note', '', null)",
        )
        .bind(`${D_ACTIVE}|GOD_01`),
    ]);

    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    const body = (await response.json()) as Envelope;
    const stances = body.denomination?.stances as Array<Record<string, unknown>>;
    const god = stances.find((stance) => stance.question_id === 'GOD_01')!;
    const sources = god.sources as Record<string, unknown[]>;
    expect(Object.keys(sources)).toEqual(['answer']);
    // Only the seeded answer citation remains; the certainty, tolerance and
    // unknown-field rows (and any bare rows without a URL) are never surfaced.
    expect(sources.answer).toHaveLength(1);
    expect((sources.answer[0] as { citation_text: string }).citation_text).toBe(
      'The Baptist Faith and Message',
    );
  });

  it('carries citations for the record, the question and each chosen option, with inferred bases flagged', async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('denominations', ?, 'founded_year', 'Early Baptist records', 'https://example.com/founded', '2026-12-01', 0)",
      ).bind(D_ACTIVE),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('denominations', ?, 'description', 'Inferred from early congregational records', '', null, 1)",
      ).bind(D_ACTIVE),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('questions', 'GOD_01', null, 'A question wording note', 'https://example.com/question', '2026-12-01', 0)",
      ),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('answer_options', 'GOD_01_A01', 'answer_text', 'A trinitarian confession', 'https://example.com/option', '2026-12-01', 0)",
      ),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('answer_options', 'GOD_01_A01', 'description', 'Inferred from the confession wording', '', null, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES ('GOD_01_A99', 'GOD_01', 'An option nobody chose', 'Not chosen', '')",
      ),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('answer_options', 'GOD_01_A99', 'answer_text', 'Not chosen, so not returned', 'https://example.com/not-chosen', '2026-12-01', 0)",
      ),
    ]);

    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    const body = (await response.json()) as Envelope;
    const denomination = body.denomination as Record<string, any>;
    expect(denomination.record_sources).toEqual({
      description: [
        { citation_text: 'Inferred from early congregational records', description: '', url: '', retrieved_at: '', is_inferred: true, source_strength: 'inferred' },
      ],
      family: [
        {
          citation_text: 'Wikipedia, "Early Christianity"',
          description:
            'The original Jerusalem community and apostolic missions, the shared root of all later Catholic, Orthodox and Oriental traditions.',
          url: 'https://en.wikipedia.org/wiki/Early_Christianity',
          retrieved_at: '2026-12-26',
          is_inferred: false,
          source_strength: 'secondary',
        },
      ],
      founded_year: [
        { citation_text: 'Early Baptist records', description: '', url: 'https://example.com/founded', retrieved_at: '2026-12-01', is_inferred: false, source_strength: 'secondary' },
      ],
    });

    const stances = denomination.stances as Array<Record<string, any>>;
    const god = stances.find((stance) => stance.question_id === 'GOD_01')!;
    expect(god.answer_option_ids).toEqual(['GOD_01_A01']);
    expect(god.question_sources).toEqual([
      { citation_text: 'A question wording note', description: '', url: 'https://example.com/question', retrieved_at: '2026-12-01', is_inferred: false, source_strength: 'secondary' },
    ]);
    expect(god.option_sources).toEqual({
      GOD_01_A01: [
        { citation_text: 'A trinitarian confession', description: '', url: 'https://example.com/option', retrieved_at: '2026-12-01', is_inferred: false, source_strength: 'secondary' },
        { citation_text: 'Inferred from the confession wording', description: '', url: '', retrieved_at: '', is_inferred: true, source_strength: 'inferred' },
      ],
    });
    // An unchosen option's citations never travel with this denomination.
    expect(JSON.stringify(denomination)).not.toContain('Not chosen');
  });

  it('orders stances by importance and keeps a blank stance', async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO questions (id, category_code, full_text) VALUES ('MET_99', 'MET', 'A question left unanswered')",
      ),
      env.DB.prepare(
        "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, 'MET_99', '', '')",
      ).bind(D_ACTIVE),
    ]);

    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    const body = (await response.json()) as Envelope;
    const stances = body.denomination?.stances as Array<Record<string, unknown>>;
    expect(stances.map((stance) => stance.question_id)).toEqual(['GOD_01', 'CHR_01', 'MET_99']);
    const blank = stances[2]!;
    expect(blank.answer_text).toBe('');
    expect(blank.answer_parts).toEqual([]);
    expect(blank.answer_labels).toEqual([]);
    expect(blank.answer_descriptions).toEqual([]);
    expect(blank.importance).toBeNull();
    expect(blank.silence_type).toBeNull();
  });

  it('distinguishes apathetic and hostile silence and carries their citations and inferred bases', async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO questions (id, category_code, full_text) VALUES ('SAL_98', 'SAL', 'Does the question apply?')",
      ),
      env.DB.prepare(
        "INSERT INTO questions (id, category_code, full_text) VALUES ('SAL_99', 'SAL', 'Is the premise accepted?')",
      ),
      env.DB.prepare(
        "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, 'SAL_98', 'Not Sure', 'Discerning')",
      ).bind(D_ACTIVE),
      env.DB.prepare(
        "INSERT INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES (?, 'SAL_99', 'Certain', 'Opposed')",
      ).bind(D_ACTIVE),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('denomination_answers', ?, 'answer', 'Inferred from the church’s wider beliefs', '', null, 1)",
      ).bind(`${D_ACTIVE}|SAL_98`),
      env.DB.prepare(
        "INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred) VALUES ('denomination_answers', ?, 'answer', 'The confession rejects the premise', 'https://example.com/confession', '2026-12-01', 0)",
      ).bind(`${D_ACTIVE}|SAL_99`),
    ]);

    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    const body = (await response.json()) as Envelope;
    const stances = body.denomination?.stances as Array<Record<string, any>>;

    const apathetic = stances.find((stance) => stance.question_id === 'SAL_98')!;
    expect(apathetic.answer_text).toBe('');
    expect(apathetic.answer_parts).toEqual([]);
    expect(apathetic.silence_type).toBe('apathetic');
    expect(apathetic.certainty).toBe('Not Sure');
    expect(apathetic.importance).toBe(2);
    expect(apathetic.sources).toEqual({
      answer: [
        {
          citation_text: 'Inferred from the church’s wider beliefs',
          description: '',
          url: '',
          retrieved_at: '',
          is_inferred: true,
          source_strength: 'inferred',
        },
      ],
    });

    const hostile = stances.find((stance) => stance.question_id === 'SAL_99')!;
    expect(hostile.answer_text).toBe('');
    expect(hostile.silence_type).toBe('hostile');
    expect(hostile.certainty).toBe('Certain');
    expect(hostile.importance).toBe(1);
    expect(hostile.sources).toEqual({
      answer: [
        {
          citation_text: 'The confession rejects the premise',
          description: '',
          url: 'https://example.com/confession',
          retrieved_at: '2026-12-01',
          is_inferred: false,
          source_strength: 'secondary',
        },
      ],
    });
  });

  it('hides an unknown tolerance as a null importance', async () => {
    await env.DB
      .prepare("UPDATE denomination_answers SET tolerance = 'Not a real tier' WHERE question_id = 'GOD_01'")
      .run();
    const response = await dispatch(get(`/api/denominations/${D_ACTIVE}`));
    const body = (await response.json()) as Envelope;
    const stances = body.denomination?.stances as Array<Record<string, unknown>>;
    const god = stances.find((stance) => stance.question_id === 'GOD_01')!;
    expect(god.importance).toBeNull();
  });
});

describe('GET /api/denominations/families', () => {
  it('lists families with total and active counts, and no scoring keys', async () => {
    const response = await dispatch(get('/api/denominations/families'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    const body = (await response.json()) as {
      ok: boolean;
      families: Array<{ family: string; count: number; active_count: number }>;
    };
    expect(body.ok).toBe(true);
    expect(body.families).toEqual([
      { family: 'Baptist', count: 2, active_count: 1, approx_members: null, description: null },
    ]);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/theol_cons|social_cons|super_nat|answer_scoring|hidden_dimensions/i);
  });

  it('rejects a write with 405', async () => {
    const response = await dispatch(
      new IncomingRequest(`${API}/api/denominations/families`, { method: 'POST' }),
    );
    expect(response.status).toBe(405);
  });
});
