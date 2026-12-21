// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

import { GET, PATCH } from "@/app/api/settings/database/route";
import { backupDbFileAwaited } from "@/lib/db/backup";
import { getDatabaseSettings, updateDatabaseSettings } from "@/lib/db/databaseSettings";

vi.mock("@/shared/utils/apiAuth", () => ({ isAuthenticated: async () => true }));
vi.mock("@/lib/db/backup", () => ({ backupDbFileAwaited: vi.fn() }));
vi.mock("@/lib/db/databaseSettings", () => ({
  getDatabaseSettings: vi.fn(() => ({ cache: {} })),
  updateDatabaseSettings: vi.fn(),
}));
vi.mock("@/lib/db/cacheSecrets", () => ({ redactCacheSecrets: vi.fn() }));

const url = "http://localhost/api/settings/database";

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it.each(["null", '{"logs":false}', '{"unknown":true}'])(
  "rejects %s before backup or write",
  async (body) => {
    const response = await PATCH(new NextRequest(url, { method: "PATCH", body }));
    expect(response.status).toBe(400);
    expect(backupDbFileAwaited).not.toHaveBeenCalled();
    expect(updateDatabaseSettings).not.toHaveBeenCalled();
  }
);

it("keeps a non-Error read failure out of the response", async () => {
  const failure = { detail: "internal read failure" };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getDatabaseSettings).mockImplementationOnce(() => {
    throw failure;
  });
  const response = await GET(new NextRequest(url));
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Failed to load database settings" });
});

it("reports malformed JSON without writing settings", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await PATCH(new NextRequest(url, { method: "PATCH", body: "{" }));
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Failed to update database settings" });
  expect(backupDbFileAwaited).not.toHaveBeenCalled();
  expect(updateDatabaseSettings).not.toHaveBeenCalled();
});

it("passes a partial logs update through without filling omitted settings", async () => {
  vi.mocked(backupDbFileAwaited).mockResolvedValueOnce(null);
  const patch = { logs: { detailedLogsEnabled: false } };
  const response = await PATCH(
    new NextRequest(url, { method: "PATCH", body: JSON.stringify(patch) })
  );
  expect(response.status).toBe(200);
  expect(updateDatabaseSettings).toHaveBeenCalledExactlyOnceWith(patch);
});
