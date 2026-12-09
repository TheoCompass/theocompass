/**
 * theocompass-d1-schema — read-only Cloudflare D1 audit tools for TheoCompass.
 *
 * Registers four tools that speak the Cloudflare D1 HTTP API directly:
 * tc_audit_denominations, tc_audit_selected_options, tc_dataset_summary and
 * tc_stale_denominations. The plugin imports neither dsh-d1 nor any other
 * plugin at runtime; `lib/d1.js` contains its own HTTP client.
 *
 * All four tools are strictly read-only: they take no SQL from the model, run
 * fixed SELECT statements, and every statement is wrapped by
 * `SELECT * FROM (…) LIMIT 1001` in `lib/d1.js`.
 *
 * @module theocompass-d1-schema
 */

import { resolveCredentials, resolveDatabaseId } from './lib/config.js';
import { createD1Client, rowsToObjects } from './lib/d1.js';
import {
  SQL,
  shapeAuditDenominations,
  shapeAuditSelectedOptions,
  shapeDatasetSummary,
  shapeStaleDenominations,
} from './lib/queries.js';

export const name = 'theocompass-d1-schema';
export const inject = ['tools'];

/** No tool accepts a parameter: every query is a fixed constant. */
const NO_PARAMETERS = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};

/** Read the harness cancellation signal from the second execute() argument. */
function signalOf(exec) {
  const signal = exec?.signal;
  return signal instanceof AbortSignal ? signal : undefined;
}

/**
 * Create the per-call query runner.
 *
 * Credentials are read from the environment on every call (never cached), so
 * a token rotation is picked up without reloading the plugin.
 *
 * @param {string} databaseId Validated D1 database UUID.
 * @returns {(innerSql: string, exec: unknown) => Promise<Record<string, unknown>[]>} Runner.
 */
function makeRunner(databaseId) {
  return async function run(innerSql, exec) {
    const { accountId, token } = resolveCredentials(process.env);
    const client = createD1Client({ accountId, databaseId, token });
    const { columns, rows } = await client.query(innerSql, { signal: signalOf(exec) });
    return rowsToObjects(columns, rows);
  };
}

/** Schema for tc_audit_denominations. */
const AUDIT_DENOMINATIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    active_count: { type: 'integer', description: 'Number of active denominations audited.' },
    flagged_count: {
      type: 'integer',
      description: 'Number of active denominations with zero quick-mode answers.',
    },
    denominations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          family: { type: 'string' },
          answer_count: {
            type: 'integer',
            description: 'Rows in denomination_answers for this denomination.',
          },
          quick_questions_total: {
            type: 'integer',
            description: 'Questions with include_quick = 1.',
          },
          quick_questions_missing: {
            type: 'integer',
            description: 'Quick-mode questions with no denomination_answers row for this denomination.',
          },
          quick_answered: {
            type: 'integer',
            description: 'Quick-mode questions that do have an answer row.',
          },
          flagged: {
            type: 'boolean',
            description: 'True when this active denomination has zero quick-mode answers.',
          },
        },
        required: [
          'id',
          'name',
          'family',
          'answer_count',
          'quick_questions_total',
          'quick_questions_missing',
          'quick_answered',
          'flagged',
        ],
      },
    },
  },
  required: ['active_count', 'flagged_count', 'denominations'],
};

/** Schema for tc_audit_selected_options. */
const AUDIT_SELECTED_OPTIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    count: { type: 'integer', description: 'Rows returned (never more than 100).' },
    truncated: {
      type: 'boolean',
      description: 'True when more than 100 mismatching rows exist.',
    },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          denomination_id: { type: 'string' },
          question_id: { type: 'string' },
          answer_text: { type: 'string' },
        },
        required: ['denomination_id', 'question_id', 'answer_text'],
      },
    },
  },
  required: ['count', 'truncated', 'rows'],
};

/** Schema for tc_dataset_summary. */
const DATASET_SUMMARY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    dataset_version: { type: 'string', description: 'app_meta.dataset_version, or "".' },
    dataset_version_present: {
      type: 'boolean',
      description: 'False when app_meta has no dataset_version row.',
    },
    row_counts: {
      type: 'object',
      additionalProperties: false,
      properties: {
        questions: { type: 'integer' },
        answer_options: { type: 'integer' },
        answer_scoring: { type: 'integer' },
        denominations: { type: 'integer' },
        denomination_answers: { type: 'integer' },
        denomination_selected_options: { type: 'integer' },
        denomination_families: { type: 'integer' },
      },
      required: [
        'questions',
        'answer_options',
        'answer_scoring',
        'denominations',
        'denomination_answers',
        'denomination_selected_options',
        'denomination_families',
      ],
    },
  },
  required: ['dataset_version', 'dataset_version_present', 'row_counts'],
};

/** Schema for tc_stale_denominations. */
const STALE_DENOMINATIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mode: { type: 'string', description: 'Compass mode that was checked (quick).' },
    count: { type: 'integer', description: 'Number of stale active denominations.' },
    denominations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          family: { type: 'string' },
        },
        required: ['id', 'name', 'family'],
      },
    },
  },
  required: ['mode', 'count', 'denominations'],
};

/**
 * Build the four tool definitions for one database.
 *
 * Exported for tests; `apply` registers the result.
 *
 * @param {string} databaseId Validated D1 database UUID.
 * @returns {object[]} Registry-ready tool definitions.
 */
export function buildTools(databaseId) {
  const run = makeRunner(databaseId);

  return [
    {
      name: 'tc_audit_denominations',
      description:
        'Read-only audit of active TheoCompass denominations. Returns id, name, family, the number of denomination_answers rows, quick-mode question coverage (questions.include_quick = 1), and a flag for any active denomination with zero quick-mode answers. The query is wrapped in a SELECT * FROM (…) LIMIT 1001 guard.',
      parameters: NO_PARAMETERS,
      output: {
        schema: AUDIT_DENOMINATIONS_SCHEMA,
        render: (_args, value) => {
          const active = Number(value?.active_count ?? 0);
          const flagged = Number(value?.flagged_count ?? 0);
          const names = (Array.isArray(value?.denominations) ? value.denominations : [])
            .filter((row) => row.flagged === true)
            .map((row) => row.name);
          const tail =
            flagged === 0
              ? 'none lack quick-mode answers.'
              : 'flagged: ' + names.join(', ') + '.';
          return [
            {
              type: 'text',
              text: active + ' active denomination(s) audited; ' + flagged + ' ' + tail,
            },
          ];
        },
      },
      timeoutMs: 30_000,
      isConcurrencySafe: true,
      async execute(_args, exec) {
        return shapeAuditDenominations(await run(SQL.auditDenominations, exec));
      },
    },
    {
      name: 'tc_audit_selected_options',
      description:
        'Read-only audit: returns denomination_selected_options rows whose answer_text does not match any answer_options.answer_text for the same question_id. Returns at most 100 rows and sets truncated when more exist. The query is wrapped in a SELECT * FROM (…) LIMIT 1001 guard.',
      parameters: NO_PARAMETERS,
      output: {
        schema: AUDIT_SELECTED_OPTIONS_SCHEMA,
        render: (_args, value) => {
          const count = Number(value?.count ?? 0);
          const truncated = value?.truncated === true;
          return [
            {
              type: 'text',
              text:
                count +
                ' mismatching selected-option row(s)' +
                (truncated ? ' (capped at 100; more exist).' : '.'),
            },
          ];
        },
      },
      timeoutMs: 30_000,
      isConcurrencySafe: true,
      async execute(_args, exec) {
        return shapeAuditSelectedOptions(await run(SQL.auditSelectedOptions, exec));
      },
    },
    {
      name: 'tc_dataset_summary',
      description:
        'Read-only dataset snapshot: app_meta.dataset_version plus the row count for questions, answer_options, answer_scoring, denominations, denomination_answers, denomination_selected_options and denomination_families. The query is wrapped in a SELECT * FROM (…) LIMIT 1001 guard.',
      parameters: NO_PARAMETERS,
      output: {
        schema: DATASET_SUMMARY_SCHEMA,
        render: (_args, value) => {
          const counts = value?.row_counts ?? {};
          const version = value?.dataset_version_present === true ? value.dataset_version : '(missing)';
          const parts = Object.entries(counts).map(([table, count]) => table + '=' + count);
          return [
            {
              type: 'text',
              text: 'TheoCompass dataset ' + version + ': ' + parts.join(', ') + '.',
            },
          ];
        },
      },
      timeoutMs: 30_000,
      isConcurrencySafe: true,
      async execute(_args, exec) {
        return shapeDatasetSummary(await run(SQL.datasetSummary, exec));
      },
    },
    {
      name: 'tc_stale_denominations',
      description:
        'Read-only audit: returns active denominations that have no denomination_compass_coordinates row for quick mode. The query is wrapped in a SELECT * FROM (…) LIMIT 1001 guard.',
      parameters: NO_PARAMETERS,
      output: {
        schema: STALE_DENOMINATIONS_SCHEMA,
        render: (_args, value) => {
          const count = Number(value?.count ?? 0);
          const names = (Array.isArray(value?.denominations) ? value.denominations : []).map(
            (row) => row.name,
          );
          return [
            {
              type: 'text',
              text:
                count +
                ' active denomination(s) lack quick-mode compass coordinates' +
                (count > 0 ? ': ' + names.join(', ') + '.' : '.'),
            },
          ];
        },
      },
      timeoutMs: 30_000,
      isConcurrencySafe: true,
      async execute(_args, exec) {
        return shapeStaleDenominations(await run(SQL.staleDenominations, exec));
      },
    },
  ];
}

/**
 * Activate the plugin.
 *
 * `config.databaseId` is validated here, so a missing or malformed id fails
 * activation loudly. Credentials stay in the environment and are resolved per
 * call.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx Harness context.
 * @param {unknown} config Plugin config (`{ databaseId }`).
 * @returns {void}
 */
export function apply(ctx, config) {
  const databaseId = resolveDatabaseId(config);
  for (const definition of buildTools(databaseId)) ctx.tools.register(definition);
}
