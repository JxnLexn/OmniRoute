import type { UsageQuota } from "./quota.ts";

interface CreditSummary {
  remainingCredits: number;
  planCredits: number;
  extraCreditsInferred: number;
  overPlan: boolean;
  limitReached: boolean;
}

// Providers calculate monthly capacity differently when credits exceed the plan.
export function monthlyCreditUsage<T extends UsageQuota>(
  plan: string,
  monthly: T,
  credits: CreditSummary
) {
  return {
    plan,
    quotas: { monthly },
    remainingCredits: credits.remainingCredits,
    planCredits: credits.planCredits,
    extraCreditsInferred: credits.extraCreditsInferred,
    overPlan: credits.overPlan,
    limitReached: credits.limitReached,
  };
}
