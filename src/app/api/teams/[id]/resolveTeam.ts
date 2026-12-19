import { NextResponse } from "next/server";

import { getTeam } from "@/lib/db/teams";
import { buildErrorBody } from "@omniroute/open-sse/utils/error";

export type RouteParams = { params: Promise<{ id: string }> };

export function resolveTeam({ id }: { id: string }) {
  const team = getTeam(id);
  if (!team) return NextResponse.json(buildErrorBody(404, "Team not found"), { status: 404 });
  return { id, team };
}
