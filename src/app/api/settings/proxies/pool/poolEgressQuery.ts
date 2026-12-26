import { errorResponse } from "@omniroute/open-sse/utils/error";
import { proxyPoolEgressObservationQuerySchema } from "@/shared/validation/schemas";
import {
  formatValidationMessage,
  isValidationFailure,
  validateBody,
} from "@/shared/validation/helpers";

export function parsePoolEgressQuery(url: string) {
  const { searchParams } = new URL(url);
  const validation = validateBody(proxyPoolEgressObservationQuerySchema, {
    scope: searchParams.get("scope") ?? undefined,
    scopeId: searchParams.get("scopeId"),
  });
  if (isValidationFailure(validation)) {
    return { rejection: errorResponse(400, formatValidationMessage(validation.error)) };
  }
  const { scope, scopeId } = validation.data;
  return { scope, scopeId: scope === "global" ? null : (scopeId ?? null) };
}
