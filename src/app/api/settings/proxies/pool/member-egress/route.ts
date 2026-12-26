import { errorResponse } from "@omniroute/open-sse/utils/error";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { readPoolMemberEgressObservation } from "@/lib/proxyPoolEgressObservation";
import { parsePoolEgressQuery } from "../poolEgressQuery";

// Last observed egress IP per member of a proxy pool, read from the proxy log. Kept
// apart from GET /api/settings/proxies/pool on purpose: a failure here answers null and
// can never break the pool editor. Same management-auth tier as the pool route.
//
//   GET ?scope=global|provider|account|combo|key&scopeId=
//     -> { windowHours, members: [{ host, port, egressIp, at }] }
//      | null (read failed, or the PROXY_POOL_EGRESS_OBSERVATION feature flag is off)
//     -> 400 on an unknown scope or a missing scopeId outside global

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;
  try {
    const query = parsePoolEgressQuery(request.url);
    if ("rejection" in query) return query.rejection;
    return Response.json(await readPoolMemberEgressObservation(query.scope, query.scopeId));
  } catch {
    return errorResponse(500, "Failed to load pool member egress");
  }
}
