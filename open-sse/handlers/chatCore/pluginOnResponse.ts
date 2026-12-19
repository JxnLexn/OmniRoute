/**
 * Chat plugin lifecycle. The request gate handles blocking and logging.
 * Response and stream notifications never wait for plugin completion.
 * Load the plugin runtime only when a hook actually runs.
 */

/** Payload passed to plugin onResponse hooks from chatCore success paths. */
export type PluginOnResponsePayload = {
  status: number;
  /** Client-facing JSON body (non-streaming only). */
  data?: unknown;
  /** True when the handler returns an SSE stream whose body is not yet available. */
  streamed?: boolean;
};

export type ChatPluginInput = {
  requestId: string;
  body: unknown;
  model: string | null | undefined;
  provider: string | null | undefined;
  apiKeyInfo: unknown;
  headers?: Record<string, string | string[] | undefined>;
};

// Both phases need a fresh metadata object but the same headers reference:
// the plugin runtime keys metadata carried across attempts by that snapshot.
function pluginContext(args: ChatPluginInput) {
  return {
    requestId: args.requestId,
    body: args.body,
    model: args.model,
    provider: args.provider,
    apiKeyInfo: args.apiKeyInfo,
    headers: args.headers,
    metadata: {},
  };
}

export async function runRequestPlugins(args: ChatPluginInput) {
  const { runOnRequest } = await import("@/lib/plugins/hooks");
  const context = pluginContext(args);
  const result = await runOnRequest(context);
  if (!result?.blocked && result?.metadata) {
    Object.assign(context.metadata, result.metadata);
  }
  return result;
}

export async function runPluginOnResponseHook(
  args: ChatPluginInput & { response: PluginOnResponsePayload }
): Promise<void> {
  try {
    const { runOnResponse } = await import("@/lib/plugins/hooks");
    runOnResponse(pluginContext(args), args.response).catch(() => {});
  } catch (_) {
    /* plugin onResponse optional */
  }
}

/**
 * Payload passed to plugin onStreamComplete hooks after a streaming response is consumed.
 * Carries usage token counts, timing metrics (latency, TTFT), model, provider, and error code.
 */
export type PluginOnStreamCompletePayload = {
  status: number;
  /** Correlates this stream-completion event with the originating request — the same
   *  id passed to onRequest/onResponse for the request (chatCore's traceId). (#11825) */
  requestId?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    reasoning_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  timing?: {
    latencyMs: number;
    ttft?: number;
  };
  model?: string;
  provider?: string;
  errorCode?: string;
};

/**
 * Run plugin onStreamComplete hooks — fire-and-forget and fail-open.
 * Called inside the onStreamComplete callback (chatCore.ts) where usage and timing data
 * converge after an SSE stream is fully consumed.
 */
export async function runPluginOnStreamCompleteHook(args: {
  status: number;
  usage?: Record<string, unknown>;
  ttft?: number;
  model: string | null | undefined;
  provider: string | null | undefined;
  errorCode?: string | null | undefined;
  startTime: number;
  requestId?: string;
}): Promise<void> {
  try {
    const { runOnStreamComplete } = await import("@/lib/plugins/hooks");
    runOnStreamComplete({
      status: args.status,
      requestId: args.requestId,
      usage: args.usage as PluginOnStreamCompletePayload["usage"],
      timing: {
        latencyMs: Date.now() - args.startTime,
        ttft: args.ttft,
      },
      model: args.model ?? undefined,
      provider: args.provider ?? undefined,
      errorCode: args.errorCode ?? undefined,
    }).catch(() => {});
  } catch (_) {
    /* plugin onStreamComplete optional */
  }
}
