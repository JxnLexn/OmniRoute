import { errorResponse } from "@omniroute/open-sse/utils/error";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { readPoolEgressObservation } from "@/lib/proxyPoolEgressObservation";
import { parsePoolEgressQuery } from "../poolEgressQuery";

// Observed egress spread of a proxy pool, read from the proxy log (numbers only). Kept
// apart from GET /api/settings/proxies/pool on purpose: a failure here answers null and
// can never break the pool editor. Same management-auth tier as the pool route.
//
//   GET ?scope=global|provider|account|combo|key&scopeId=
//     -> { connections, distinctExits, maxConnectionsOnOneExit, windowHours, failures }
//      | null (read failed, or the PROXY_POOL_EGRESS_OBSERVATION feature flag is off)
//     -> 400 on an unknown scope or a missing scopeId outside global
//
// `failures` groups failed proxied requests by exit and by error family over
// the same window; requests logged without attribution land in `unattributed`.

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;
  try {
    const query = parsePoolEgressQuery(request.url);
    if ("rejection" in query) return query.rejection;
    return Response.json(readPoolEgressObservation(query.scope, query.scopeId));
  } catch {
    return errorResponse(500, "Failed to load pool egress observation");
  }
}
