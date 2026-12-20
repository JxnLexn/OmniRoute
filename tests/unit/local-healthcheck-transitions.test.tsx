import { expect, it, vi } from "vitest";
import { getHealthStatus, sweep } from "../../src/lib/localHealthCheck";

vi.mock("@/lib/db/readCache", () => ({
  getCachedProviderNodes: () => [
    { id: "local-test", prefix: "demo", baseUrl: "http://127.0.0.1/v1" },
  ],
  getCachedRawProviderConnections: () => [{ provider: "local-test", isActive: true }],
}));
vi.mock("@/lib/db/models", () => ({
  getAllCustomModels: () => ({}),
  getAllSyncedAvailableModels: () => ({}),
}));
vi.mock("@/lib/db/providerNodeSelect", () => ({ nodeTypeFromId: () => "local" }));
vi.mock("@/shared/utils/testProcess", () => ({ isAutomatedTestProcess: () => true }));

it("updates every probe but logs only health transitions", async () => {
  const probe = vi.fn();
  for (const status of [200, 503, 502, 401]) {
    probe.mockResolvedValueOnce(new Response(null, { status }));
  }
  vi.stubGlobal("fetch", probe);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await sweep();
    expect(log).not.toHaveBeenCalled();
    await sweep();
    expect(log).toHaveBeenCalledWith(
      "[LocalHealthCheck]",
      expect.stringContaining("demo is now unhealthy (HTTP 503)")
    );
    await sweep();
    expect(getHealthStatus("local-test")).toMatchObject({
      consecutiveFailures: 2,
      lastError: "HTTP 502",
    });
    expect(log).toHaveBeenCalledTimes(1);
    await sweep();
    expect(getHealthStatus("local-test")).toMatchObject({
      isHealthy: true,
      consecutiveFailures: 0,
    });
    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenLastCalledWith(
      "[LocalHealthCheck]",
      expect.stringContaining("demo is now healthy [")
    );
  } finally {
    globalThis.__omnirouteLocalHC?.healthCache.delete("local-test");
    log.mockRestore();
    vi.unstubAllGlobals();
  }
});
