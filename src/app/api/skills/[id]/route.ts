import { NextResponse } from "next/server";
import { updateSkill } from "@/lib/db/skills";
import { skillRegistry } from "@/lib/skills/registry";
import { z } from "zod";
import { validateBody, isValidationFailure } from "@/shared/validation/helpers";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { sanitizeErrorMessage } from "@omniroute/open-sse/utils/error";

const updateSkillSchema = z.object({
  enabled: z.boolean().optional(),
  mode: z.enum(["on", "off", "auto"]).optional(),
});

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const authError = await requireManagementAuth(_request);
  if (authError) return authError;

  try {
    const { id } = await props.params;
    const deleted = await skillRegistry.unregisterById(id);
    if (!deleted) {
      return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const error = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error }, { status: 500 });
  }
}

function buildSkillPatch({ enabled, mode }: z.infer<typeof updateSkillSchema>) {
  const patch: Record<string, unknown> = {};
  if (enabled !== undefined) {
    patch.enabled = enabled ? 1 : 0;
    // Legacy toggles must also update mode so an enabled skill cannot remain off.
    if (mode === undefined) patch.mode = enabled ? "on" : "off";
  }
  if (mode !== undefined) {
    // Explicit mode takes precedence and keeps the legacy enabled column in sync.
    patch.mode = mode;
    patch.enabled = mode === "off" ? 0 : 1;
  }
  return patch;
}

export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const { id } = await props.params;
    const rawBody = await request.json();
    const validation = validateBody(updateSkillSchema, rawBody);
    if (isValidationFailure(validation)) {
      return NextResponse.json(validation.error, { status: 400 });
    }

    const patch = buildSkillPatch(validation.data);
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "No update payload provided" }, { status: 400 });
    }

    updateSkill(id, patch);

    await skillRegistry.loadFromDatabase();

    return NextResponse.json({
      success: true,
      enabled: validation.data.enabled,
      mode: validation.data.mode,
    });
  } catch (err: unknown) {
    const error = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error }, { status: 500 });
  }
}
