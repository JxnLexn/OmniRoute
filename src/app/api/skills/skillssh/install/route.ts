import { NextResponse } from "next/server";
import { z } from "zod";
import { GLOBAL_SKILL_OWNER_ID, skillRegistry } from "@/lib/skills/registry";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import {
  fetchSkillMd,
  SkillsShSourceSchema,
  SkillsShSkillIdSchema,
  SkillsShVersionSchema,
} from "@/lib/skills/skillssh";
import { getSkillsProviderSetting } from "@/lib/skills/providerSettings";
import { sanitizeErrorMessage } from "@omniroute/open-sse/utils/error";
import { readSkillInstallBody } from "../../skillInstallBody";

const skillsshInstallSchema = z.object({
  name: z.string().min(1).max(64),
  description: z.string().min(1).max(1024),
  source: SkillsShSourceSchema,
  skillId: SkillsShSkillIdSchema,
  version: SkillsShVersionSchema,
});

export async function POST(request: Request) {
  // The installed skill is global and injected into every key's requests, so this
  // stays authenticated when login is off.
  const authError = await requireManagementAuth(request, { alwaysRequireAuth: true });
  if (authError) return authError;
  try {
    const provider = await getSkillsProviderSetting();
    if (provider !== "skillssh") {
      return NextResponse.json(
        {
          error:
            "Active skills provider is not skills.sh. Switch provider in Settings → Memory & Skills.",
        },
        { status: 409 }
      );
    }

    const validation = await readSkillInstallBody(request, skillsshInstallSchema);
    if ("response" in validation) return validation.response;
    const { name, description, source, skillId, version } = validation.data;

    const skillMdContent = await fetchSkillMd(source, skillId);

    const skill = await skillRegistry.register({
      name,
      version,
      description,
      schema: { input: { content: "string" }, output: { result: "string" } },
      handler: `// Installed from skills.sh\n// Source: ${source}/${skillId}\n// SKILL.md content:\n${skillMdContent}`,
      apiKeyId: GLOBAL_SKILL_OWNER_ID,
      enabled: true,
      mode: "auto",
      sourceProvider: "skillssh",
      tags: ["popular", "community"],
      installCount: 1,
    });

    return NextResponse.json({ success: true, id: skill.id });
  } catch (err: unknown) {
    const error = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error }, { status: 500 });
  }
}
