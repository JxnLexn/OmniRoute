// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import {
  consumeGrokResetCredit,
  GrokResetCreditError,
  listGrokResetCredits,
} from "@/lib/usage/grokResetCredits";

const { lookup, release } = vi.hoisted(() => ({ lookup: vi.fn(), release: vi.fn() }));
vi.mock("@/lib/db/providers", () => ({ getProviderConnectionById: lookup }));
vi.mock("@/lib/exclusiveLeaseIsolation", () => ({
  isConnectionUnavailableToAuxiliaryActivity: () => false,
}));
vi.mock("@/lib/usage/providerLimits", () => ({
  refreshAndUpdateCredentials: async (connection: unknown) => ({ connection }),
  fetchAndPersistProviderLimits: async () => ({ usage: { remaining: 5 } }),
}));
vi.mock("@/lib/usage/resetCreditCooldownRelease", () => ({
  releaseGrokCooldownAfterResetCredit: release,
}));
vi.mock("@omniroute/open-sse/services/grokCliQuotaFetcher.ts", () => ({
  invalidateGrokCliQuotaCache: vi.fn(),
}));
vi.mock("@omniroute/open-sse/services/grokResetCredits.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@omniroute/open-sse/services/grokResetCredits.ts")>()),
  consumeGrokResetCredit: async () => "reset",
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("preserves an existing reset credit error", async () => {
  const failure = new GrokResetCreditError(409, "busy", "Busy");
  lookup.mockRejectedValueOnce(failure);
  await expect(listGrokResetCredits("id")).rejects.toBe(failure);
});

it("maps non-Error failures to the operation that failed", async () => {
  lookup.mockRejectedValue("unavailable");
  await expect(listGrokResetCredits("id")).rejects.toMatchObject({
    status: 500,
    code: "grok_reset_credit_list_failed",
  });
  await expect(consumeGrokResetCredit("id", "key")).rejects.toMatchObject({
    status: 500,
    code: "grok_reset_credit_failed",
  });
});

it("keeps the successful redemption when local cooldown release rejects", async () => {
  lookup.mockResolvedValueOnce({
    id: "id",
    provider: "grok-cli",
    authType: "oauth",
    accessToken: "fixture",
  });
  release.mockRejectedValueOnce("unavailable");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await expect(consumeGrokResetCredit("id", "key")).resolves.toEqual({
    outcome: "reset",
    usage: { remaining: 5 },
  });
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("Cooldown release failed for id"));
});
