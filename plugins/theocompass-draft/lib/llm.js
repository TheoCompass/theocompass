function draftLlmError(message, code, cause) {
  const error = new Error(`theocompass-draft: ${message}`, cause === undefined ? undefined : { cause });
  error.name = 'DraftLlmError';
  error.code = code;
  return error;
}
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
function abortedError() {
  return draftLlmError('model call was aborted', 'ABORTED');
}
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
