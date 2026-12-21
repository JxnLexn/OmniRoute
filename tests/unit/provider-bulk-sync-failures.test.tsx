// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/providers/sync-models/route";

const { connections, sync } = vi.hoisted(() => ({
  connections: vi.fn<() => Promise<{ id: string; provider: string }[]>>(),
  sync: vi.fn<() => Promise<Response>>(),
}));
vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/providers", () => ({ getProviderConnections: connections }));
vi.mock("@/lib/providerModels/bulkModelSync", () => ({ canBulkSyncProvider: () => true }));
vi.mock("@/app/api/providers/[id]/sync-models/route", () => ({ POST: sync }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function submit() {
  return POST(
    new Request("https://example.test/api/providers/sync-models", {
      method: "POST",
      body: JSON.stringify({ providers: ["example"] }),
    })
  );
}

it("counts a rejected connection and still imports the next catalog", async () => {
  connections.mockResolvedValueOnce([
    { id: "first", provider: "example" },
    { id: "second", provider: "example" },
  ]);
  sync.mockRejectedValueOnce({ reason: "unavailable" }).mockResolvedValueOnce(Response.json({}));
  const response = await submit();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    results: [{ provider: "example", synced: 1, failed: 1 }],
  });
  expect(sync).toHaveBeenCalledTimes(2);
});

it("reports a target lookup failure without exposing the rejection or starting imports", async () => {
  connections.mockRejectedValueOnce("internal lookup details");
  const response = await submit();
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({
    error: { message: "Failed to sync provider catalogs" },
  });
  expect(sync).not.toHaveBeenCalled();
});

it("counts every connection when building a provider request fails before the import", async () => {
  // A lone surrogate makes encodeURIComponent reject the connection id.
  connections.mockResolvedValueOnce([
    { id: "\uD800", provider: "example" },
    { id: "second", provider: "example" },
  ]);
  const response = await submit();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    results: [{ provider: "example", synced: 0, failed: 2 }],
  });
  expect(sync).not.toHaveBeenCalled();
});
