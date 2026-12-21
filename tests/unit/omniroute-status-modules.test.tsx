// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { buildOmniRouteStatus } from "@/lib/omnirouteStatus";

vi.mock("@/lib/db/core", () => ({
  pingDb: () => true,
  getDbInstance: () => ({
    prepare: () => ({ all: () => [{ is_active: 1 }, { is_active: 1 }, { is_active: 0 }] }),
  }),
}));
vi.mock("@/lib/db/quotaPools", () => ({ listPools: () => ({ items: [] }) }));

afterEach(() => {
  vi.doUnmock("@/shared/utils/circuitBreaker");
  vi.doUnmock("../../open-sse/services/quotaMonitor");
  vi.resetModules();
});

function unavailable(): never {
  throw new Error("module unavailable");
}

it.each([true, false])(
  "reports quota monitoring independently of circuit availability (%s)",
  async (circuitsAvailable) => {
    vi.doMock(
      "@/shared/utils/circuitBreaker",
      circuitsAvailable
        ? () => ({
            getAllCircuitBreakerStatuses: () =>
              ["OPEN", "CLOSED", "HALF_OPEN", "OPEN"].map((state) => ({ state })),
          })
        : unavailable
    );
    vi.doMock(
      "../../open-sse/services/quotaMonitor",
      circuitsAvailable
        ? unavailable
        : () => ({
            getQuotaMonitorSummary: () => ({ active: 1 }),
          })
    );
    const status = await buildOmniRouteStatus();
    expect(status.circuits).toMatchObject(
      circuitsAvailable ? { open: 2, closed: 1, halfOpen: 1 } : { status: "unknown" }
    );
    expect(status.quotaMonitoring).toMatchObject(
      circuitsAvailable
        ? { authoritative: 0, unsupported: null, status: "unknown" }
        : { authoritative: 1, unsupported: 1, status: "partial" }
    );
  }
);
