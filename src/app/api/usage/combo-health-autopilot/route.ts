import { NextResponse } from "next/server";
import { z } from "zod";

import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { buildComboHealthAutopilotReport } from "@/lib/monitoring/comboHealthAutopilot";
import { comboForecastSchema, readComboForecastQuery } from "../comboForecastQuery";

const querySchema = comboForecastSchema("24h").extend({
  includeHealthy: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .default(false),
  includeActions: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .default(true),
});

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const parsed = querySchema.safeParse({
      ...readComboForecastQuery(searchParams),
      includeHealthy: searchParams.get("includeHealthy") || undefined,
      includeActions: searchParams.get("includeActions") || undefined,
    });

    if (parsed.success === false) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid query parameters" },
        { status: 400 }
      );
    }

    const report = await buildComboHealthAutopilotReport(parsed.data);
    if (parsed.data.comboId && report.summary.comboCount === 0) {
      return NextResponse.json({ error: "Combo not found" }, { status: 404 });
    }

    return NextResponse.json(report);
  } catch (error) {
    console.error("[API] GET /api/usage/combo-health-autopilot error:", error);
    return NextResponse.json(
      { error: "Failed to build combo health autopilot report" },
      { status: 500 }
    );
  }
}
