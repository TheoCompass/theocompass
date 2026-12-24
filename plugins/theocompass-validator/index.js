import { renderReport } from './lib/report.js';
import { defineTool } from '../../shared/tools/define-tool.js';
import { validateFile } from './lib/validate.js';
export const name = 'theocompass-validator';
export const inject = ['tools'];
export function apply(ctx, config) {
  void config;
  ctx.tools.register(
    defineTool({
      name: 'validate_theocompass_csv',
      description:
        'Validate one TheoCompass master export with a strict RFC 4180 parser and report every rule violation with its row and column. Takes a CSV or TSV path (questions, answer options/scoring, hidden dimensions, denominations, or families); sibling master files in the same folder are located automatically for cross-table checks. Rules: answer_options.id <-> answer_scoring.answer_id 1:1; selected answers exist in answer_options for that question; selected question ids exist in questions.id; certainty in {Certain, Pretty Sure, Leaning, Not Sure} and tolerance in {Discerning, Charitable, Extremely Accepting, Opposed, Salvation issue} unless the whole triplet is blank; denomination family exists in denomination_families.family_name; active rows carry a description; axis columns are numeric (or an explicit N/A) and within 0-100. Returns ok, errors[{row, column, rule, message}], summary. Row is the 1-based physical line (header is 1, 0 means file level).',
      parameters: {
        filePath: {
          type: 'string',
          description:
            'Path to a TheoCompass master CSV/TSV. Relative paths resolve against the session working directory.',
          required: true,
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: {
              type: 'boolean',
              description: 'True only when the file produced no errors.',
              required: true,
            },
            errors: {
              type: 'array',
              description: 'Rule violations in row order; capped at 500 entries.',
              required: true,
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  row: {
                    type: 'number',
                    description: '1-based physical line in the validated file; 0 means file level.',
                    required: true,
                  },
                  column: {
                    type: 'string',
                    description: 'Header name of the offending column; empty when not column specific.',
                    required: true,
                  },
                  rule: {
                    type: 'string',
                    description: 'Stable rule id, e.g. answer_option_scoring_pairing or axis_range.',
                    required: true,
                  },
                  message: {
                    type: 'string',
                    description: 'Human explanation that names the offending value.',
                    required: true,
                  },
                },
              },
            },
            summary: {
              type: 'string',
              description: 'One-paragraph digest: file facts, error counts per rule, references used.',
              required: true,
            },
          },
        },
        render: (_args, value) => [{ type: 'text', text: renderReport(value) }],
      },
      timeoutMs: 60_000,
      isConcurrencySafe: true,
      async execute(args, exec) {
        const cwd = exec?.agent?.session?.header?.cwd;
        return await validateFile(typeof args.filePath === 'string' ? args.filePath : '', {
          cwd: typeof cwd === 'string' && cwd !== '' ? cwd : process.cwd(),
        });
      },
    }),
  );
}
