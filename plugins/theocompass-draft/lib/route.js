/**
 * Model-route resolution for theocompass-draft.
 *
 * The bundle can pin a provider/model in its config. When it does not, the
 * tool follows the harness default model so a profile does not have to repeat
 * the model id in two places.
 *
 * @module theocompass-draft/route
 */

/** @returns {boolean} True for a non-empty string after trimming. */
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Validate and normalize the plugin config.
 *
 * @param {unknown} config Plugin config.
 * @returns {{provider?: string, model?: string, maxTokens?: number, temperature?: number}} Normalized config.
 * @throws {Error} When config is malformed.
 */
export function resolveDraftConfig(config) {
  const cfg = config !== null && typeof config === 'object' && !Array.isArray(config) ? config : {};

  const provider = cfg.provider;
  const model = cfg.model;
  const hasProvider = provider !== undefined;
  const hasModel = model !== undefined;
  if (hasProvider !== hasModel) {
    throw new Error(
      'theocompass-draft: config.provider and config.model must be set together, or both omitted to use the harness default model.',
    );
  }

  /** @type {{provider?: string, model?: string, maxTokens?: number, temperature?: number}} */
  const normalized = {};
  if (hasProvider) {
    if (!isNonEmptyString(provider)) {
      throw new Error('theocompass-draft: config.provider must be a non-empty string.');
    }
    if (!isNonEmptyString(model)) {
      throw new Error('theocompass-draft: config.model must be a non-empty string.');
    }
    normalized.provider = provider.trim();
    normalized.model = model.trim();
  }

  if (cfg.maxTokens !== undefined) {
    if (
      typeof cfg.maxTokens !== 'number' ||
      !Number.isInteger(cfg.maxTokens) ||
      cfg.maxTokens <= 0
    ) {
      throw new Error('theocompass-draft: config.maxTokens must be a positive integer.');
    }
    normalized.maxTokens = cfg.maxTokens;
  }

  if (cfg.temperature !== undefined) {
    if (
      typeof cfg.temperature !== 'number' ||
      !Number.isFinite(cfg.temperature) ||
      cfg.temperature < 0 ||
      cfg.temperature > 2
    ) {
      throw new Error('theocompass-draft: config.temperature must be a finite number from 0 to 2.');
    }
    normalized.temperature = cfg.temperature;
  }

  return normalized;
}

/**
 * Resolve the provider/model route for one call.
 *
 * Resolution happens at execute time so a saved default-model change is
 * picked up without reloading the plugin.
 *
 * @param {{get: (name: string) => any}} ctx Harness context.
 * @param {{provider?: string, model?: string}} config Normalized plugin config.
 * @returns {{provider: string, model: string, reasoningEffort?: string}} Route for `ctx.llm.stream`.
 * @throws {Error} When neither config nor the harness default supplies a route.
 */
export function resolveModelRoute(ctx, config) {
  if (config.provider !== undefined && config.model !== undefined) {
    return { provider: config.provider, model: config.model };
  }

  const defaults = typeof ctx?.get === 'function' ? ctx.get('agentDefaultModel') : undefined;
  if (defaults !== undefined && defaults !== null && typeof defaults.currentSelection === 'function') {
    const selection = defaults.currentSelection();
    if (isNonEmptyString(selection?.provider) && isNonEmptyString(selection?.model)) {
      return {
        provider: selection.provider,
        model: selection.model,
        ...(isNonEmptyString(selection.reasoningEffort)
          ? { reasoningEffort: selection.reasoningEffort }
          : {}),
      };
    }
  }

  throw new Error(
    'theocompass-draft: no model route is available. Set config.provider and config.model on the plugin row, or save a harness default model.',
  );
}
