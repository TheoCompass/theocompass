import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

/**
 * Regression for the hidden-dimension rule "any positive weight counts"
 * (docs/DATA_AUTHORING_RULES.md §2.3): a weight below 50 is a real axis, and
 * only N/A (NULL) / 0 is skipped. The Worker used to gate on `>= 50`, so a
 * 25 weight was silently treated as a dropped axis.
 */

type CalcResponse = {
  userDimCoords: Record<string, number>;
};

async function calculate(payload: unknown): Promise<CalcResponse> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    new IncomingRequest('https://example.com/api/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
    env,
    ctx
  );
  await waitOnExecutionContext(ctx);
  const body = await response.json<any>();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body as CalcResponse;
}

function insertRow(table: string, values: Record<string, string | number | null>): string {
  const columns = Object.keys(values);
  const literals = columns.map((column) => {
    const value = values[column];
    if (value === null) return 'NULL';
    return typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`;
  });
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${literals.join(', ')});`;
}

function question(id: string, displayOrder: number) {
  return {
    id,
    category_code: 'TST',
    priority_score: 8,
    full_text: `Question ${id}?`,
    include_quick: 1,
    display_order_quick: displayOrder,
    include_standard: 1,
    display_order_standard: displayOrder,
    include_deep: 1,
    display_order_deep: displayOrder,
  };
}

beforeAll(async () => {
  await env.DB.batch([
    env.DB.prepare(insertRow('app_meta', { key: 'dataset_version', value: 'test-dataset' })),
    env.DB.prepare(insertRow('questions', question('Q_LOW', 1))),
    env.DB.prepare(insertRow('questions', question('Q_NA', 2))),
    env.DB.prepare(
      insertRow('answer_options', {
        id: 'A_LOW',
        question_id: 'Q_LOW',
        answer_text: 'Low-weight option',
        theological_label: 'Low Label',
        description: 'First option.',
      })
    ),
    env.DB.prepare(
      insertRow('answer_options', {
        id: 'A_NA',
        question_id: 'Q_NA',
        answer_text: 'Dropped-axis option',
        theological_label: 'Dropped Label',
        description: 'Second option.',
      })
    ),
    // 25 < 50 was the old floor; this axis must still be scored.
    env.DB.prepare(insertRow('hidden_dimensions', { question_id: 'Q_LOW', theol_cons_lib: 25 })),
    // N/A axis: every hidden weight is NULL, so no axis should count.
    env.DB.prepare(
      insertRow('hidden_dimensions', {
        question_id: 'Q_NA',
        theol_cons_lib: null,
        social_cons_lib: null,
        counter_pro_modern: null,
        super_nat: null,
        cult_sep_eng: null,
        cleric_egal: null,
        div_hum_agency: null,
        commun_indiv: null,
        liturg_spont: null,
        sacram_funct: null,
        literal_crit: null,
        intellect_exper: null,
      })
    ),
    env.DB.prepare(insertRow('answer_scoring', { answer_id: 'A_LOW', theol_cons_lib: 100 })),
    env.DB.prepare(insertRow('answer_scoring', { answer_id: 'A_NA', theol_cons_lib: 100 })),
  ]);

  await env.THEOCOMPASS_CACHE.put(
    'denomination_profiles',
    JSON.stringify({
      denominations: {
        D1: {
          denomination: {
            id: 'D1',
            name: 'Tradition One',
            family: 'FamA',
            description: 'Test tradition.',
            founded: '1900',
            region: 'West',
          },
          perQuestion: {
            Q_LOW: {
              answered: true,
              posture: 'affirmed',
              C: 2,
              T: 2,
              splitCount: 1,
              dimensions: { Theol_Cons_Lib: { values: [100] } },
            },
            Q_NA: {
              answered: true,
              posture: 'affirmed',
              C: 2,
              T: 2,
              splitCount: 1,
              dimensions: { Theol_Cons_Lib: { values: [100] } },
            },
          },
        },
      },
      families: {
        FamA: {
          coordinates: { quick: { x: 10, y: 20 } },
          metadata: {
            description: 'One family.',
            founded: '1900',
            region: 'West',
            members: '1M',
          },
        },
      },
    })
  );
});

describe('hidden-dimension weights below 50', () => {
  it('counts a weight of 25 as a real axis in the user fingerprint', async () => {
    const res = await calculate({
      Q_LOW: {
        questionId: 'Q_LOW',
        answerId: 'A_LOW',
        answerIds: ['A_LOW'],
        certainty: 3,
        tolerance: 0,
        isSilence: false,
      },
    });

    // 100 is the option's position on Theol_Cons_Lib. A skipped axis would
    // leave the neutral 50 default here instead.
    expect(res.userDimCoords.theolconslib).toBe(100);
  });

  it('still skips an axis whose hidden weight is N/A (NULL)', async () => {
    const res = await calculate({
      Q_NA: {
        questionId: 'Q_NA',
        answerId: 'A_NA',
        answerIds: ['A_NA'],
        certainty: 3,
        tolerance: 0,
        isSilence: false,
      },
    });

    expect(res.userDimCoords.theolconslib).toBe(50);
  });
});
