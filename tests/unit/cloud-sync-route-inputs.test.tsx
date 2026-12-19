// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/sync/cloud/route";

const mocks = vi.hoisted(() => ({ syncToCloud: vi.fn(), updateSettings: vi.fn() }));
vi.mock("@/shared/utils/apiAuth", () => ({ isAuthenticated: () => true }));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: () => "local-machine" }));
vi.mock("@/lib/cloudSync", () => ({ syncToCloud: mocks.syncToCloud }));
vi.mock("@/lib/db/apiKeys", () => ({ getClientApiKeys: () => [{}] }));
vi.mock("@/lib/db/settings", () => ({ updateSettings: mocks.updateSettings }));
vi.mock(
  "@omniroute/open-sse/utils/error",
  () => import("@omniroute/open-sse/utils/errorSanitization")
);

afterEach(() => {
  vi.clearAllMocks();
});

function submit(body: string) {
  return POST(new NextRequest("https://example.org/api/sync/cloud", { method: "POST", body }));
}

it("reports malformed JSON before dispatching a sync", async () => {
  const response = await submit("{");
  expect(response.status).toBe(400);
  expect(mocks.syncToCloud).not.toHaveBeenCalled();
});

it("preserves sync results and the server-selected machine ID", async () => {
  const result = { success: true, changes: { updated: 0 } };
  mocks.syncToCloud.mockResolvedValueOnce(result);
  const response = await submit(JSON.stringify({ action: "sync", machineId: "other" }));
  expect(mocks.syncToCloud).toHaveBeenCalledWith("local-machine");
  expect(await response.json()).toEqual(result);
});

it("does not enable sync if the initial operation fails", async () => {
  mocks.syncToCloud.mockResolvedValueOnce({ error: "unavailable" });
  const response = await submit(
    JSON.stringify({ action: "enable", acknowledgeCredentialUpload: true })
  );
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: "Cloud sync failed: unavailable" });
  expect(mocks.updateSettings).not.toHaveBeenCalled();
});
