import { createErrorResponse } from "@/lib/api/errorResponse";

export async function parseJsonBody(
  request: Request
): Promise<{ body: unknown } | { error: Response }> {
  try {
    return { body: await request.json() };
  } catch {
    return {
      error: createErrorResponse({
        status: 400,
        message: "Invalid JSON body",
        type: "invalid_request",
      }),
    };
  }
}
