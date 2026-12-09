/**
 * theocompass-draft — drafting-only denomination tool for TheoCompass.
 *
 * Registers one tool, `draft_denomination`, which asks the currently selected
 * model for a JSON draft, then validates every id and enum against the
 * caller-supplied allow-lists and checks that each requested question is
 * answered exactly once. The plugin imports no DSH package at runtime and has
 * no D1 client: it cannot write to the database.
 *
 * @module theocompass-draft
 */

import {
  buildSystemPrompt,
  parseDraftResponse,
  validateDraftArgs,
} from './lib/draft.js';
import { collectDraftText } from './lib/llm.js';
import { resolveDraftConfig, resolveModelRoute } from './lib/route.js';

export const name = 'theocompass-draft';
export const inject = ['tools', 'llm'];

/** Tool parameters, model-facing raw JSON Schema. */
const PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: [
    'denominationName',
    'questionIds',
    'allowedFamilies',
    'allowedCertainty',
    'allowedTolerance',
  ],
  properties: {
    denominationName: {
      type: 'string',
      minLength: 1,
      description: 'Name of the denomination to draft.',
    },
    questionIds: {
      type: 'array',
      minItems: 1,
      items: { type: 'string', minLength: 1 },
      description:
        'Question ids the draft must answer exactly once. Every returned question_id must be in this list, and every requested id must be present exactly once.',
    },
    allowedFamilies: {
      type: 'array',
      minItems: 1,
      items: { type: 'string', minLength: 1 },
      description: 'Family names the draft may choose from. The returned family must be one of these.',
    },
    allowedCertainty: {
      type: 'array',
      minItems: 1,
      items: { type: 'string', minLength: 1 },
      description: 'Certainty values the draft may use.',
    },
    allowedTolerance: {
      type: 'array',
      minItems: 1,
      items: { type: 'string', minLength: 1 },
      description: 'Tolerance values the draft may use.',
    },
  },
};

/** Tool result schema: a success result or a parse failure. */
const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: {
    ok: {
      type: 'boolean',
      description: 'True only when parsing succeeded and no validation violations were found.',
    },
    draft: {
      type: 'object',
      additionalProperties: true,
      description: 'Parsed model draft. Always an object; empty when the root value was not an object.',
    },
    violations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Path-qualified validation problems. Empty when ok is true.',
    },
    error: {
      type: 'string',
      enum: ['parse_failed'],
      description: 'Set only when the model response was not valid JSON.',
    },
    raw: {
      type: 'string',
      description: 'Raw model response, present only with error = "parse_failed".',
    },
  },
};

/**
 * Read the harness cancellation signal from the second execute() argument.
 *
 * @param {unknown} exec Tool execution context.
 * @returns {AbortSignal | undefined} Signal when the host supplied one.
 */
function signalOf(exec) {
  const signal = exec?.signal;
  return typeof AbortSignal !== 'undefined' && signal instanceof AbortSignal ? signal : undefined;
}

/**
 * Render a one-line tool result for the conversation.
 *
 * @param {{denominationName?: string}} args Validated arguments.
 * @param {object} value Tool result.
 * @returns {{type: 'text', text: string}[]} Render blocks.
 */
function renderDraft(args, value) {
  if (value?.error === 'parse_failed') {
    const raw = typeof value.raw === 'string' ? value.raw : '';
    return [
      {
        type: 'text',
        text:
          'draft_denomination: the model response for ' +
          JSON.stringify(args?.denominationName ?? 'the denomination') +
          ' was not valid JSON; ' +
          raw.length +
          ' character(s) kept as raw.',
      },
    ];
  }

  const draft =
    value?.draft !== null && typeof value?.draft === 'object' && !Array.isArray(value.draft)
      ? value.draft
      : {};
  const family = typeof draft.family === 'string' ? draft.family : 'unknown family';
  const answerCount = Array.isArray(draft.answers) ? draft.answers.length : 0;
  const violations = Array.isArray(value?.violations) ? value.violations : [];

  return [
    {
      type: 'text',
      text:
        'draft_denomination: ' +
        family +
        ', ' +
        answerCount +
        ' answer(s), ' +
        (violations.length === 0
          ? 'no violations.'
          : violations.length + ' violation(s).'),
    },
  ];
}

/**
 * Build the tool definition for one plugin instance.
 *
 * Exported for tests; `apply` registers the result.
 *
 * @param {{tools: {register: (definition: object) => void}, llm: object, get?: (name: string) => any}} ctx Harness context.
 * @param {unknown} config Plugin config (`{ provider?, model?, maxTokens?, temperature? }`).
 * @returns {object} Registry-ready tool definition.
 */
export function createTool(ctx, config) {
  const draftConfig = resolveDraftConfig(config);

  return {
    name: 'draft_denomination',
    description:
      'Draft TheoCompass denomination answers with the selected model. Takes the denomination name, question ids, and allow-lists for family, certainty, and tolerance. Returns a parsed JSON draft plus any violations, including missing or duplicate answers for requested question ids; it never writes to D1. On non-JSON model output it returns error "parse_failed" with the raw text.',
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render: renderDraft,
    },
    timeoutMs: 120_000,
    isConcurrencySafe: true,
    async execute(args, exec) {
      const input = validateDraftArgs(args);
      const route = resolveModelRoute(ctx, draftConfig);
      const signal = signalOf(exec);

      /** @type {Record<string, unknown>} */
      const options = {
        ...route,
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Draft the answers now.' }],
          },
        ],
        system: buildSystemPrompt(input),
        ...(draftConfig.maxTokens === undefined ? {} : { maxTokens: draftConfig.maxTokens }),
        ...(draftConfig.temperature === undefined
          ? {}
          : { temperature: draftConfig.temperature }),
        ...(signal === undefined ? {} : { signal }),
      };

      const text = await collectDraftText(ctx, options);
      return parseDraftResponse(text, input);
    },
  };
}

/**
 * Activate the plugin.
 *
 * @param {object} ctx Harness context.
 * @param {unknown} config Plugin config.
 * @returns {void}
 */
export function apply(ctx, config) {
  ctx.tools.register(createTool(ctx, config));
}
