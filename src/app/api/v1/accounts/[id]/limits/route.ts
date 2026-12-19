import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { readIssuanceLimitBody } from "@/app/api/v1/_helpers/issuanceLimitBody";
import { setAccountKeyLimit, getAccountKeyLimit } from "@/lib/db/registeredKeys";

// Issuance caps are operator configuration read by POST /api/v1/registered-keys, so this route
// takes the same management credential — see ../../../registered-keys/route.ts for why the guard
// is explicit here.

/**
 * GET /api/v1/accounts/[id]/limits
 * Get the current issuance limits for an account.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const resolvedParams = await params;
  const limits = getAccountKeyLimit(resolvedParams.id);
  return NextResponse.json({ accountId: resolvedParams.id, limits: limits ?? null });
}

/**
 * PUT /api/v1/accounts/[id]/limits
 * Configure issuance limits for an account.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const validation = await readIssuanceLimitBody(request);
  if (validation instanceof Response) return validation;

  const resolvedParams = await params;
  setAccountKeyLimit(resolvedParams.id, validation.data);
  const updated = getAccountKeyLimit(resolvedParams.id);
  return NextResponse.json({ accountId: resolvedParams.id, limits: updated });
}
