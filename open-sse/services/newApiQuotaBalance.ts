import { toRecord } from "./usage/scalars.ts";

// AgentRouter allows numeric prefixes. Aggregator nodes require a complete number.
export function parseNewApiQuotaBalance(
  data: unknown,
  quotaPerUnit: number,
  parseNumber: (value: unknown, fallback: number) => number
) {
  const obj = toRecord(data);
  const dataObj = toRecord(obj.data);

  const rawQuotaValue = "quota" in dataObj ? dataObj.quota : obj.quota;
  if (rawQuotaValue === undefined) return null;

  const rawQuota = parseNumber(rawQuotaValue, -1);
  if (rawQuota < 0) return null;

  const dollarBalance = rawQuota / quotaPerUnit;
  const limitReached = rawQuota <= 0;
  // No known upstream "total" grant to compute a real percentage against — follow
  // DeepSeek's boolean-availability precedent (0% used = has balance, 100% = exhausted).
  const percentUsed = limitReached ? 1 : 0;

  return {
    used: percentUsed * 100,
    total: 100,
    percentUsed,
    resetAt: null,
    rawQuota,
    dollarBalance,
    limitReached,
  };
}
