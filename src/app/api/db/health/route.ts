import { NextResponse } from "next/server";
import { runManagedDbHealthCheck } from "@/lib/db/core";
import { isAuthenticated } from "@/shared/utils/apiAuth";
import { sanitizeErrorMessage } from "@omniroute/open-sse/utils/error";

async function handleHealthCheck(request: Request, operation: "diagnosis" | "repair") {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: { message: "Authentication required" } }, { status: 401 });
  }

  try {
    return NextResponse.json(
      await runManagedDbHealthCheck(
        operation === "repair"
          ? { autoRepair: true }
          : { autoRepair: false, skipIntegrityCheck: true }
      )
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[API] DB health ${operation} failed:`, message);
    return NextResponse.json(
      { error: { message: sanitizeErrorMessage(message) } },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleHealthCheck(request, "diagnosis");
}

export async function POST(request: Request) {
  return handleHealthCheck(request, "repair");
}
