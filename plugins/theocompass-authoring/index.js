import { defineTool } from '../../shared/tools/define-tool.js';
import { applyTools } from './lib/tools-apply.js';
import { batchTools } from './lib/tools-batch.js';
import { reviewTools } from './lib/tools-review.js';
export const name = 'theocompass-authoring';
export const inject = ['tools'];
export function apply(ctx, config) {
  const add = (def) => ctx.tools.register(defineTool({ timeoutMs: 30_000, ...def }));
  for (const def of [...reviewTools, ...applyTools(config ?? {}), ...batchTools]) add(def);
}
