import { attachOmniRouteMetaHeaders } from "@/domain/omnirouteResponseMeta";
import { generateRequestId } from "@/shared/utils/requestId";

/** Finalize a successful decision after accounting, retaining the endpoint's cache policy. */
export function decisionSuccessResponse(
  body: unknown,
  headers: Headers,
  meta: { provider: string; model: string; costUsd: number; startTime: number }
): Response {
  attachOmniRouteMetaHeaders(headers, {
    provider: meta.provider,
    model: meta.model,
    costUsd: meta.costUsd,
    latencyMs: Date.now() - meta.startTime,
    requestId: generateRequestId(),
  });
  return new Response(JSON.stringify(body), { status: 200, headers });
}
