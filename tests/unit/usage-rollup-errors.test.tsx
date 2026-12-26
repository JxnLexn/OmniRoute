// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import {
  rollupDailyUsage,
  rollupHourlyQuota,
  rollupUsageHistoryBeforeDate,
} from "@/lib/usage/aggregateHistory";

const { prepare } = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/lib/db/core", () => ({ getDbInstance: () => ({ prepare }) }));
vi.mock("@/lib/db/databaseSettings", () => ({ getUserDatabaseSettings: vi.fn() }));
vi.mock("@/lib/usage/costCalculator", () => ({ calculateCost: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  prepare.mockReset();
});

const from = "2026-01-01";
const to = "2026-01-02";
it.each([
  { label: "Daily", run: () => rollupDailyUsage(from, to), reason: new Error("offline") },
  { label: "Hourly", run: () => rollupHourlyQuota(from, to), reason: "busy" },
  { label: "usage_history", run: () => rollupUsageHistoryBeforeDate(to), reason: { code: "busy" } },
])(
  "$label rollup reports a failed database read without counting writes",
  async ({ label, run, reason }) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    prepare.mockImplementationOnce(() => {
      throw reason;
    });

    await expect(run()).resolves.toStrictEqual({ processed: 0, inserted: 0, errors: 1 });
    expect(prepare).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toBe(`[Aggregation] ${label} rollup error:`);
    expect(log.mock.calls[0][1]).toBe(reason);
  }
);
