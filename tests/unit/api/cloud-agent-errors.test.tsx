// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import * as credentials from "@/app/api/v1/agents/credentials/route";
import * as health from "@/app/api/v1/agents/health/route";
import * as tasks from "@/app/api/v1/agents/tasks/route";
import * as task from "@/app/api/v1/agents/tasks/[id]/route";

const { authorize, sanitize } = vi.hoisted(() => ({ authorize: vi.fn(), sanitize: vi.fn() }));
vi.mock("pino", () => ({ default: () => ({ error: vi.fn() }) }));
vi.mock("@/lib/cloudAgent/registry", () => ({}));
vi.mock("@/lib/cloudAgent/credentials", () => ({}));
vi.mock("@/lib/cloudAgent/db", () => ({ createCloudAgentTaskTable: vi.fn() }));
vi.mock("@/lib/cloudAgent/api", () => ({
  requireCloudAgentManagementAuth: authorize,
  getCloudAgentCorsHeaders: (request: Request) => ({
    "Access-Control-Allow-Origin": request.headers.get("origin"),
  }),
}));
vi.mock("@omniroute/open-sse/utils/error", () => ({ sanitizeErrorMessage: sanitize }));

const request = new NextRequest("http://localhost/api/v1/agents/health", {
  headers: { origin: "http://localhost" },
});
for (const [name, handler] of Object.entries({
  listCredentials: credentials.GET,
  saveCredentials: credentials.POST,
  health: health.GET,
  list: tasks.GET,
  create: tasks.POST,
  clear: tasks.DELETE,
  read: task.GET,
  update: task.POST,
  remove: task.DELETE,
})) {
  it(name + " keeps the sanitized 500 response and request CORS headers", async () => {
    authorize.mockRejectedValueOnce(new Error("internal"));
    sanitize.mockReturnValueOnce("safe");
    const response = await handler(request, { params: Promise.resolve({ id: "test" }) });
    expect(sanitize).toHaveBeenLastCalledWith("internal");
    expect(response.status).toBe(500);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost");
    expect(await response.json()).toEqual({ error: "safe" });
  });
}

it("uses the fallback when the sanitizer returns an empty message", async () => {
  authorize.mockRejectedValueOnce("unexpected");
  sanitize.mockReturnValueOnce("");
  const response = await health.GET(request);
  expect(sanitize).toHaveBeenLastCalledWith("Unknown error");
  expect(await response.json()).toEqual({ error: "Internal server error" });
});
