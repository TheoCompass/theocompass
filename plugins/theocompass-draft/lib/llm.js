/**
 * One-shot text collection over the harness streaming LLM API.
 *
 * `ctx.llm.stream()` is the call surface: it returns an async iterable of
 * chunks rather than a `complete()` promise. Adapter failures arrive as a
 * terminal `finish` chunk with `reason.kind` "error" or "aborted", so this
 * module turns them into thrown errors after collecting any text deltas.
 *
 * @module theocompass-draft/llm
 */

/**
 * Build a typed drafting failure.
 *
 * @param {string} message Human-readable failure.
 * @param {string} code Stable failure code.
 * @param {unknown} [cause] Original cause.
 * @returns {Error} Error with a `code` and `failure` field.
 */
function draftLlmError(message, code, cause) {
  const error = new Error(`theocompass-draft: ${message}`, cause === undefined ? undefined : { cause });
  error.name = 'DraftLlmError';
  error.code = code;
  return error;
}

/**
 * Normalize any stream/adapter failure into a DraftLlmError.
 *
 * @param {unknown} error Thrown value.
 * @param {AbortSignal | undefined} signal Call signal.
 * @returns {Error} Normalized error.
 */
function normalizeLlmError(error, signal) {
  if (error instanceof Error && error.name === 'DraftLlmError') return error;

  const failure =
    error !== null && typeof error === 'object' && error.failure !== undefined
      ? error.failure
      : undefined;
  const message =
    typeof failure?.message === 'string' && failure.message !== ''
      ? failure.message
      : error instanceof Error && error.message !== ''
        ? error.message
        : String(error);
  const code =
    typeof failure?.code === 'string' && failure.code !== ''
      ? failure.code
      : signal?.aborted === true
        ? 'ABORTED'
        : 'LLM_ERROR';

  const normalized = draftLlmError(`model call failed: ${message}`, code, error);
  if (failure !== undefined) normalized.failure = failure;
  return normalized;
}

/** @returns {Error} A cancellation error carrying the ABORTED code. */
function abortedError() {
  return draftLlmError('model call was aborted', 'ABORTED');
}

/**
 * Call `ctx.llm.stream()` once and return the concatenated text.
 *
 * Text deltas are authoritative. A `block-end` text block is used only when
 * the adapter emitted no text delta at all, which keeps a single response from
 * being counted twice if an adapter emits both forms.
 *
 * @param {{llm: {stream: (options: object) => AsyncIterable<object>}}} ctx Harness context.
 * @param {object} options Fully assembled `GenerateOptions`.
 * @returns {Promise<string>} Model text.
 * @throws {Error} On adapter failure, cancellation, or an invalid stream.
 */
export async function collectDraftText(ctx, options) {
  if (options.signal?.aborted === true) throw abortedError();

  let stream;
  try {
    stream = ctx.llm.stream(options);
  } catch (error) {
    throw normalizeLlmError(error, options.signal);
  }

  let text = '';
  let fallbackText = '';
  let sawTextDelta = false;

  try {
    for await (const chunk of stream) {
      if (options.signal?.aborted === true) throw abortedError();

      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') {
        text += chunk.text;
        sawTextDelta = true;
        continue;
      }

      if (chunk?.type === 'block-end' && !sawTextDelta && chunk.block?.type === 'text') {
        if (typeof chunk.block.text === 'string') fallbackText += chunk.block.text;
        continue;
      }

      if (chunk?.type === 'finish') {
        const reason = chunk.reason;
        if (reason?.kind === 'error' || reason?.kind === 'aborted') {
          const failure = reason.failure;
          const message =
            typeof failure?.message === 'string' && failure.message !== ''
              ? failure.message
              : reason.kind === 'aborted'
                ? 'model call was aborted'
                : 'model call failed';
          const code =
            typeof failure?.code === 'string' && failure.code !== ''
              ? failure.code
              : reason.kind === 'aborted'
                ? 'ABORTED'
                : 'LLM_ERROR';
          const error = draftLlmError(`model call failed: ${message}`, code);
          if (failure !== undefined) error.failure = failure;
          throw error;
        }
        break;
      }
    }
  } catch (error) {
    throw normalizeLlmError(error, options.signal);
  }

  return sawTextDelta ? text : fallbackText;
}
