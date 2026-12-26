import { z } from "zod";
import { handleFirecrawlMap } from "@omniroute/open-sse/handlers/firecrawlMap.ts";
import { errorResponse } from "@omniroute/open-sse/utils/error.ts";
import { getProviderCredentialsWithQuotaPreflight } from "@/sse/services/auth";
import { enforceClientApiRouteAuth } from "@/shared/utils/clientApiRouteAuth";
import { enforceApiKeyPolicy } from "@/shared/utils/apiKeyPolicy";
import { recordUnpricedSpecialtyRequest } from "@/lib/usage/specialtyRequestAccounting";
import { toCallLogApiKeyContext } from "@/lib/usage/callLogApiKeyContext";
import {
  isKeyScopeBlockedCredentials,
  keyScopeBlockedResponse,
  resolveKeyConnectionScope,
  withoutKeyScopeBlocked,
} from "@/sse/services/keyConnectionScope";
import {
  validateBody,
  isValidationFailure,
  formatValidationMessage,
} from "@/shared/validation/helpers";
import {
  isAllRateLimitedCredentials,
  rateLimitedProviderResponse,
} from "@/app/api/v1/_shared/rateLimit";
import { parseAndValidatePublicUrl } from "@/shared/network/outboundUrlGuard";
import { WEB_FETCH_URL_MAX_LENGTH } from "@/shared/constants/formLimits";

const mapSchema = z.object({
  url: z
    .string()
    .max(WEB_FETCH_URL_MAX_LENGTH, `url must be at most ${WEB_FETCH_URL_MAX_LENGTH} characters`)
    .url()
    .refine((value) => {
      try {
        parseAndValidatePublicUrl(value);
        return true;
      } catch {
        return false;
      }
    }, "url must be a public http(s) URL"),
  limit: z.number().int().min(1).max(100_000).default(5000),
  search: z.string().max(500).optional(),
  sitemap: z.enum(["skip", "include", "only"]).optional(),
  includeSubdomains: z.boolean().optional(),
  ignoreQueryParameters: z.boolean().optional(),
  ignoreCache: z.boolean().optional(),
});

const CORS_HEADERS = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

function mapCredentials(selected: Record<string, unknown>) {
  return {
    apiKey: typeof selected.apiKey === "string" ? selected.apiKey : undefined,
    baseUrl: typeof selected.baseUrl === "string" ? selected.baseUrl : undefined,
    providerSpecificData:
      selected.providerSpecificData && typeof selected.providerSpecificData === "object"
        ? (selected.providerSpecificData as Record<string, unknown>)
        : undefined,
  };
}

type MapOutcome =
  | { kind: "retry"; connectionId: string }
  | { kind: "error"; response: Response }
  | { kind: "success"; payload: unknown };

function classifyMapResult(
  result: Awaited<ReturnType<typeof handleFirecrawlMap>>,
  selected: Record<string, unknown>
): MapOutcome {
  if ((result.status === 402 || result.status === 429) && typeof selected.id === "string") {
    return { kind: "retry", connectionId: selected.id };
  }
  if (result.status < 200 || result.status >= 300) {
    const upstream = result.data as { error?: unknown };
    const message = typeof upstream?.error === "string" ? upstream.error : "Firecrawl Map failed";
    return { kind: "error", response: errorResponse(result.status, message) };
  }
  const payload = result.data as { success?: unknown; links?: unknown } | null;
  if (payload?.success !== true || !Array.isArray(payload.links)) {
    return {
      kind: "error",
      response: errorResponse(502, "Firecrawl Map returned an invalid response"),
    };
  }
  return { kind: "success", payload };
}

function noConnectionResponse(exhausted: boolean) {
  if (!exhausted) return errorResponse(400, "No Firecrawl provider connection configured");
  return errorResponse(
    429,
    "All configured Firecrawl connections have exhausted credits or are rate limited"
  );
}

export async function OPTIONS() {
  return new Response(null, { headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  const startTime = Date.now();
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(400, "Invalid JSON body");
  }

  const validation = validateBody(mapSchema, rawBody);
  if (isValidationFailure(validation))
    return errorResponse(400, formatValidationMessage(validation.error));

  // A valid key or a signed-in dashboard session passes (KEA-9515).
  const authError = await enforceClientApiRouteAuth(request);
  if (authError) return authError;

  const policy = await enforceApiKeyPolicy(request, "web-fetch");
  if (policy.rejection) return policy.rejection;
  // GHSA-3w2r: Firecrawl connections stay inside the key's connection scope.
  const scope = await resolveKeyConnectionScope(policy.apiKeyInfo);
  if (scope.rejection) return scope.rejection;

  const excludedConnectionIds: string[] = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    const selection = await getProviderCredentialsWithQuotaPreflight(
      "firecrawl",
      null,
      scope.allowedConnections,
      null,
      { serviceKind: "webFetch", excludeConnectionIds: excludedConnectionIds }
    );
    if (isKeyScopeBlockedCredentials(selection) && excludedConnectionIds.length === 0) {
      return keyScopeBlockedResponse("firecrawl", selection);
    }
    const credentials = withoutKeyScopeBlocked(selection);
    if (isAllRateLimitedCredentials(credentials)) {
      return rateLimitedProviderResponse("firecrawl", credentials);
    }
    if (!credentials) return noConnectionResponse(excludedConnectionIds.length > 0);

    const selected = credentials as Record<string, unknown>;
    const result = await handleFirecrawlMap(validation.data, mapCredentials(selected));
    const outcome = classifyMapResult(result, selected);
    switch (outcome.kind) {
      case "retry":
        excludedConnectionIds.push(outcome.connectionId);
        continue;
      case "error":
        return outcome.response;
      case "success":
        await recordUnpricedSpecialtyRequest({
          endpoint: "/v1/web/map",
          provider: "firecrawl",
          model: "map",
          ...toCallLogApiKeyContext(policy.apiKeyInfo, credentials),
          startTime,
        });
        return Response.json(outcome.payload, { headers: CORS_HEADERS });
    }
  }
  return noConnectionResponse(true);
}
