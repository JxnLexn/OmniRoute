// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

import { GET } from "@/app/api/skills/collect/detect/route";
import { searchGitHubSkills } from "@/lib/skills/githubCollector";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/shared/services/cliRuntime", () => ({
  CLI_TOOL_IDS: ["cursor", "codex", "cline"],
  getCliRuntimeStatus: async (id: string) => {
    if (id === "cursor") throw new Error("unavailable");
    if (id === "cline") return { installed: false, runnable: false, reason: "not_found" };
    return { installed: true, runnable: true, command: id };
  },
}));
vi.mock("@/lib/skills/githubCollector", () => ({
  searchGitHubSkills: vi.fn(async () => ({ repos: [{ fullName: "example/codex-tools" }] })),
}));

function detect() {
  return GET(new NextRequest("https://example.test/api/skills/collect/detect"));
}

it("keeps matches for an installed tool when another check fails", async () => {
  const response = await detect();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    installedToolIds: ["codex"],
    tools: {
      codex: { reason: null },
      cline: { reason: "not_found" },
      cursor: { installed: false, runnable: false, reason: "check_failed" },
    },
    matchedSkills: [{ toolId: "codex", skillName: "codex-tools" }],
  });
});

it.each([new Error("Search unavailable"), "Search unavailable"])(
  "reports a failed search for rejection %s",
  async (reason) => {
    vi.mocked(searchGitHubSkills).mockRejectedValueOnce(reason);
    const response = await detect();
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: { message: "Search unavailable" } });
  }
);
