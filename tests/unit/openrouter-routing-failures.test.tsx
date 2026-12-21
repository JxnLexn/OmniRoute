// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { readOpenRouterRouting } from "@omniroute/open-sse/services/openRouterRouting.ts";
import { GET, PUT } from "@/app/api/settings/openrouter-routing/route";
import { updateSettings } from "@/lib/db/settings";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@omniroute/open-sse/services/openRouterRouting.ts", () => ({
  readOpenRouterRouting: vi.fn(),
}));
vi.mock("@/lib/db/settings", () => ({ updateSettings: vi.fn() }));

const url = "http://localhost/api/settings/openrouter-routing";

afterEach(() => {
  vi.restoreAllMocks();
});

test("GET reports unavailable routing without exposing the storage error", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("storage unavailable");
  vi.mocked(readOpenRouterRouting).mockRejectedValueOnce(failure);
  const response = await GET(new Request(url));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    error: { message: "OpenRouter routing policy is unavailable" },
  });
  expect(log).toHaveBeenCalledWith(expect.any(String), failure);
});

test("PUT distinguishes a rejected save from an invalid policy", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = { reason: "write conflict" };
  vi.mocked(updateSettings).mockRejectedValueOnce(failure);
  const response = await PUT(new Request(url, { method: "PUT", body: "null" }));
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({
    error: { message: "Could not save OpenRouter routing policy" },
  });
  expect(log).toHaveBeenCalledWith(expect.any(String), failure);
});
