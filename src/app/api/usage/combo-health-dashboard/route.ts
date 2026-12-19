import { NextResponse } from "next/server";
import { z } from "zod";

import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { buildComboHealthDashboardResponse } from "@/lib/usage/comboHealthDashboard";
import { buildErrorBody } from "@omniroute/open-sse/utils/error.ts";

import { createComboUsageQueryParser } from "../comboUsageQuery";

const parseQuery = createComboUsageQueryParser(z.string().uuid());

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const parsed = parseQuery(request);

    if (!parsed.success) {
      return NextResponse.json(
        buildErrorBody(400, parsed.error.issues[0]?.message ?? "Invalid query parameters"),
        { status: 400 }
      );
    }

    const response = await buildComboHealthDashboardResponse(parsed.data);
    if (parsed.data.comboId && response.health.combos.length === 0) {
      return NextResponse.json(buildErrorBody(404, "Combo not found"), { status: 404 });
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error("[API] GET /api/usage/combo-health-dashboard error:", error);
    return NextResponse.json(buildErrorBody(500, "Failed to build combo health dashboard"), {
      status: 500,
    });
  }
}
