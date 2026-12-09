import test from 'node:test';
import assert from 'node:assert/strict';

import { createTool, inject } from '../index.js';
import {
  DRAFT_INSTRUCTION,
  ToolArgsError,
  validateDraftArgs,
} from '../lib/draft.js';

const ARGS = {
  denominationName: 'Grace Fellowship',
  questionIds: ['q1', 'q2'],
  allowedFamilies: ['Baptist', 'Methodist'],
  allowedCertainty: ['Certain', 'Pretty Sure'],
  allowedTolerance: ['Discerning', 'Charitable'],
};

const VALID_DRAFT = {
  answers: [
    {
      question_id: 'q1',
      certainty: 'Certain',
      tolerance: 'Discerning',
      answer_text: 'We hold this answer with conviction.',
    },
    {
      question_id: 'q2',
      certainty: 'Pretty Sure',
      tolerance: 'Charitable',
      answer_text: 'We hold this answer with modest clarity.',
    },
  ],
  family: 'Baptist',
};

async function* streamOf(chunks) {
  for (const chunk of chunks) yield chunk;
}

function makeCtx({ chunks, selection = { provider: 'default-provider', model: 'default-model' } } = {}) {
  const calls = [];
  const ctx = {
    tools: { register() {} },
    get(name) {
      if (name === 'agentDefaultModel') {
        return { currentSelection: () => selection };
      }
      return undefined;
    },
    llm: {
      stream(options) {
        calls.push(options);
        return streamOf(
          chunks ?? [
            { type: 'text-delta', index: 0, text: JSON.stringify(VALID_DRAFT) },
            { type: 'finish', reason: { kind: 'stop' } },
          ],
        );
      },
    },
  };
  return { ctx, calls };
}

test('registers draft_denomination with required injects', async () => {
  assert.deepEqual(inject, ['tools', 'llm']);
  const { ctx } = makeCtx();
  const tool = createTool(ctx, {});
  assert.equal(tool.name, 'draft_denomination');
  assert.deepEqual(tool.parameters.required, [
    'denominationName',
    'questionIds',
    'allowedFamilies',
    'allowedCertainty',
    'allowedTolerance',
  ]);
  assert.equal(tool.output.schema.required[0], 'ok');
});

test('returns ok for a clean draft and calls the default model', async () => {
  const { ctx, calls } = makeCtx();
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, true);
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.draft, VALID_DRAFT);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].provider, 'default-provider');
  assert.equal(calls[0].model, 'default-model');
  assert.equal(calls[0].messages[0].role, 'user');
  assert.match(calls[0].system, /Grace Fellowship/);
  assert.match(calls[0].system, /"q1"/);
  assert.match(calls[0].system, /"Baptist"/);
  assert.match(calls[0].system, /"Discerning"/);
  assert.ok(calls[0].system.includes(DRAFT_INSTRUCTION));
});

test('reports every disallowed value and leaves the draft in place', async () => {
  const badDraft = {
    answers: [
      {
        question_id: 'q9',
        certainty: 'Maybe',
        tolerance: 'Strict',
        answer_text: 'An answer.',
      },
    ],
    family: 'Other',
  };
  const { ctx } = makeCtx({
    chunks: [
      { type: 'text-delta', index: 0, text: JSON.stringify(badDraft) },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, false);
  assert.deepEqual(result.draft, badDraft);
  assert.equal(result.violations.length, 6);
  assert.match(result.violations.join('\n'), /q9.*not in questionIds/);
  assert.match(result.violations.join('\n'), /Maybe.*not in allowedCertainty/);
  assert.match(result.violations.join('\n'), /Strict.*not in allowedTolerance/);
  assert.match(result.violations.join('\n'), /Other.*not in allowedFamilies/);
  assert.match(result.violations.join('\n'), /missing an answer for question_id "q1"/);
  assert.match(result.violations.join('\n'), /missing an answer for question_id "q2"/);
});

test('reports a missing requested question id', async () => {
  const partialDraft = {
    answers: [
      {
        question_id: 'q1',
        certainty: 'Certain',
        tolerance: 'Discerning',
        answer_text: 'An answer.',
      },
    ],
    family: 'Baptist',
  };
  const { ctx } = makeCtx({
    chunks: [
      { type: 'text-delta', index: 0, text: JSON.stringify(partialDraft) },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, false);
  assert.deepEqual(result.draft, partialDraft);
  assert.deepEqual(result.violations, ['answers: missing an answer for question_id "q2"']);
});

test('reports a duplicate requested question id', async () => {
  const duplicateDraft = {
    answers: [
      {
        question_id: 'q1',
        certainty: 'Certain',
        tolerance: 'Discerning',
        answer_text: 'First answer.',
      },
      {
        question_id: 'q1',
        certainty: 'Pretty Sure',
        tolerance: 'Charitable',
        answer_text: 'Second answer.',
      },
      {
        question_id: 'q2',
        certainty: 'Certain',
        tolerance: 'Discerning',
        answer_text: 'Third answer.',
      },
    ],
    family: 'Baptist',
  };
  const { ctx } = makeCtx({
    chunks: [
      { type: 'text-delta', index: 0, text: JSON.stringify(duplicateDraft) },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, false);
  assert.equal(result.violations.length, 1);
  assert.match(
    result.violations[0],
    /question_id "q1" appears 2 times \(answers\[0\], answers\[1\]\); exactly one answer is required/,
  );
});

test('reports every requested id when answers is empty', async () => {
  const { ctx } = makeCtx({
    chunks: [
      { type: 'text-delta', index: 0, text: JSON.stringify({ answers: [], family: 'Baptist' }) },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, false);
  assert.deepEqual(result.violations, [
    'answers: expected at least one answer',
    'answers: missing an answer for question_id "q1"',
    'answers: missing an answer for question_id "q2"',
  ]);
});

test('returns parse_failed with the raw response when JSON is invalid', async () => {
  const { ctx } = makeCtx({
    chunks: [
      { type: 'text-delta', index: 0, text: 'Here is your draft: not json' },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.deepEqual(result, {
    ok: false,
    error: 'parse_failed',
    raw: 'Here is your draft: not json',
  });
});

test('rejects a syntactically valid non-object root', async () => {
  const { ctx } = makeCtx({
    chunks: [
      { type: 'text-delta', index: 0, text: '[]' },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, false);
  assert.deepEqual(result.draft, {});
  assert.deepEqual(result.violations, ['<root>: expected a JSON object']);
});

test('validates answer_text', async () => {
  const { ctx } = makeCtx({
    chunks: [
      {
        type: 'text-delta',
        index: 0,
        text: JSON.stringify({
          answers: [{ question_id: 'q1', certainty: 'Certain', tolerance: 'Discerning' }],
          family: 'Baptist',
        }),
      },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, false);
  assert.match(result.violations.join('\n'), /answers\[0\]\.answer_text/);
});

test('propagates a terminal model failure as DraftLlmError', async () => {
  const { ctx } = makeCtx({
    chunks: [
      {
        type: 'finish',
        reason: {
          kind: 'error',
          failure: { message: 'rate limited', code: 'RATE_LIMIT', status: 429 },
        },
      },
    ],
  });
  const tool = createTool(ctx, {});

  await assert.rejects(tool.execute(ARGS, {}), (error) => {
    assert.equal(error.name, 'DraftLlmError');
    assert.equal(error.code, 'RATE_LIMIT');
    assert.match(error.message, /rate limited/);
    assert.equal(error.failure.status, 429);
    return true;
  });
});

test('honors an explicitly pinned route and call controls', async () => {
  const { ctx, calls } = makeCtx();
  const tool = createTool(ctx, {
    provider: 'pinned-provider',
    model: 'pinned-model',
    maxTokens: 1234,
    temperature: 0.2,
  });
  await tool.execute(ARGS, {});

  assert.equal(calls[0].provider, 'pinned-provider');
  assert.equal(calls[0].model, 'pinned-model');
  assert.equal(calls[0].maxTokens, 1234);
  assert.equal(calls[0].temperature, 0.2);
});

test('uses block-end text when an adapter emits no text deltas', async () => {
  const { ctx } = makeCtx({
    chunks: [
      {
        type: 'block-end',
        index: 0,
        block: { type: 'text', text: JSON.stringify(VALID_DRAFT) },
      },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  });
  const tool = createTool(ctx, {});
  const result = await tool.execute(ARGS, {});

  assert.equal(result.ok, true);
});

test('rejects malformed args before calling the model', async () => {
  const { ctx, calls } = makeCtx();
  const tool = createTool(ctx, {});

  await assert.rejects(
    tool.execute({ ...ARGS, questionIds: [] }, {}),
    (error) => {
      assert.ok(error instanceof ToolArgsError);
      assert.equal(error.code, 'INVALID_ARGS');
      assert.match(error.message, /questionIds/);
      return true;
    },
  );
  assert.equal(calls.length, 0);
});

test('rejects a partial provider/model pin at activation', () => {
  const { ctx } = makeCtx();
  assert.throws(
    () => createTool(ctx, { provider: 'only-provider' }),
    /must be set together/,
  );
});

test('validateDraftArgs trims and preserves order', () => {
  const input = validateDraftArgs({
    denominationName: '  Grace Fellowship  ',
    questionIds: [' q1 ', 'q2'],
    allowedFamilies: [' Baptist '],
    allowedCertainty: ['Certain'],
    allowedTolerance: ['Discerning'],
  });
  assert.equal(input.denominationName, 'Grace Fellowship');
  assert.deepEqual(input.questionIds, ['q1', 'q2']);
  assert.deepEqual(input.allowedFamilies, ['Baptist']);
});
