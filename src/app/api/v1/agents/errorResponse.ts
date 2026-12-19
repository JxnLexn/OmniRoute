import { NextResponse } from "next/server";
import { sanitizeErrorMessage } from "@omniroute/open-sse/utils/error";
import { getCloudAgentCorsHeaders } from "@/lib/cloudAgent/api";

export function cloudAgentErrorResponse(request: Request, error: unknown) {
  return NextResponse.json(
    {
      error:
        sanitizeErrorMessage(error instanceof Error ? error.message : "Unknown error") ||
        "Internal server error",
    },
    { status: 500, headers: getCloudAgentCorsHeaders(request) }
  );
}
