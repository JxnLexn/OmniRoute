import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { readIssuanceLimitBody } from "@/app/api/v1/_helpers/issuanceLimitBody";
import { setProviderKeyLimit, getProviderKeyLimit } from "@/lib/db/registeredKeys";

// Issuance caps are operator configuration read by POST /api/v1/registered-keys, so this route
// takes the same management credential — see ../../../registered-keys/route.ts for why the guard
// is explicit here.

/**
 * GET /api/v1/providers/[provider]/limits
 * Get the current issuance limits for a provider.
 */
export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const { provider } = await params;
  const limits = getProviderKeyLimit(provider);
  return NextResponse.json({ provider, limits: limits ?? null });
}

/**
 * PUT /api/v1/providers/[provider]/limits
 * Configure issuance limits for a provider.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const validation = await readIssuanceLimitBody(request);
  if (validation instanceof Response) return validation;

  const { provider } = await params;
  setProviderKeyLimit(provider, validation.data);
  const updated = getProviderKeyLimit(provider);
  return NextResponse.json({ provider, limits: updated });
}
