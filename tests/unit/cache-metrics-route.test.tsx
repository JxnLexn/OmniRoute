// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { DELETE, GET } from "@/app/api/settings/cache-metrics/route";
import { getCacheMetrics, resetCacheMetrics } from "@/lib/db/settings";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/settings", () => ({ getCacheMetrics: vi.fn(), resetCacheMetrics: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
});

for (const [method, handler, operation, failure, message] of [
  ["GET", GET, getCacheMetrics, new Error("storage unavailable"), "Failed to load cache metrics"],
  [
    "DELETE",
    DELETE,
    resetCacheMetrics,
    { reason: "write conflict" },
    "Failed to reset cache metrics",
  ],
] as const) {
  test(method + " logs the storage failure but returns only the public message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(operation).mockRejectedValueOnce(failure);
    const response = await handler(
      new Request("http://localhost/api/settings/cache-metrics", { method })
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: message });
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
  });
}
