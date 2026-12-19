import { expect, it, vi } from "vitest";

import * as members from "@/app/api/teams/[id]/members/route";
import * as usage from "@/app/api/teams/[id]/usage/route";

const lookup = vi.hoisted(() => vi.fn(() => null));
vi.mock("@/lib/db/teams", () => ({ getTeam: lookup }));
vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/compliance", () => ({}));
vi.mock("@/lib/db/teamUsageAnalytics", () => ({}));

it.each([
  ["GET", "members", members.GET],
  ["PUT", "members", members.PUT],
  ["DELETE", "members", members.DELETE],
  ["GET", "usage", usage.GET],
] as const)(
  "%s %s returns 404 before validating input for a missing team",
  async (method, path, handle) => {
    lookup.mockClear();
    const request = new Request(`http://localhost/api/teams/missing/${path}?startDate=invalid`, {
      method,
    });
    const response = await handle(request, { params: Promise.resolve({ id: "missing" }) });
    expect(lookup).toHaveBeenCalledExactlyOnceWith("missing");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Team not found" } });
  }
);
