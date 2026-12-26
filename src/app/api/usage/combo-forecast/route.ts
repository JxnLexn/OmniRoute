import { NextResponse } from "next/server";

import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { buildComboForecastResponse } from "@/lib/usage/comboForecast";
import { comboForecastSchema, readComboForecastQuery } from "../comboForecastQuery";

const querySchema = comboForecastSchema("7d");

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const parsed = querySchema.safeParse(readComboForecastQuery(searchParams));

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid query parameters" },
        { status: 400 }
      );
    }

    const response = await buildComboForecastResponse(parsed.data);
    if (parsed.data.comboId && response.combos.length === 0) {
      return NextResponse.json({ error: "Combo not found" }, { status: 404 });
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error("[API] GET /api/usage/combo-forecast error:", error);
    return NextResponse.json({ error: "Failed to build combo forecast" }, { status: 500 });
  }
}
