import { NextResponse } from "next/server";
import type { z } from "zod";

import { isValidationFailure, validateBody } from "@/shared/validation/helpers";

// These routes return schema errors directly and malformed JSON as a single error string.
export async function readSkillInstallBody<TSchema extends z.ZodTypeAny>(
  request: Request,
  schema: TSchema
) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return { response: NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }) };
  }
  const validation = validateBody(schema, rawBody);
  if (isValidationFailure(validation)) {
    return { response: NextResponse.json(validation.error, { status: 400 }) };
  }
  return validation;
}
