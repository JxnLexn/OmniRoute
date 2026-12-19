import { getPool } from "@/lib/db/quotaPools";
import { buildPoolUsageSnapshot } from "./poolUsageSnapshot";
import type { PoolUsageSnapshot, QuotaStore } from "./types";

/** Pool metadata lives in SQLite even when counters are stored in Redis. */
export async function readStorePoolUsage(
  poolId: string,
  plan?: {
    dimensions: Array<{ unit: string; window: string; limit: number }>;
    peek: QuotaStore["peek"];
  }
): Promise<PoolUsageSnapshot> {
  const nowMs = Date.now();
  const pool = getPool(poolId);
  // Only a resolved provider plan supplies the dimensions to enumerate.
  if (!pool || !plan) {
    return { poolId, generatedAt: new Date(nowMs).toISOString(), dimensions: [] };
  }

  return buildPoolUsageSnapshot(poolId, pool.allocations, plan.dimensions, plan.peek, nowMs);
}
