// @vitest-environment node
import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/models/route";

vi.mock("@/models", () => ({
  getModelAliases: async () => ({ "aa/first": "Preferred" }),
  getProviderConnections: async () => [
    { id: "one", provider: "alpha" },
    { id: "two", provider: "disabled", isActive: false },
  ],
}));
vi.mock("@/shared/constants/models", () => ({
  AI_MODELS: [
    { provider: "aa", model: "first", name: "First" },
    { provider: "disabled", model: "second", name: "Second" },
  ],
  PROVIDER_ID_TO_ALIAS: { alpha: "aa" },
}));
vi.mock("@/lib/db/settings", () => ({ getSettings: async () => ({ hidePaidModels: false }) }));
vi.mock("@/lib/modelCapabilities", () => ({
  createModelCapabilityResolutionSnapshot: () => ({ customModelsByProvider: {} }),
  getResolvedModelCapabilities: () => ({ supportsVision: true }),
}));
vi.mock("@/lib/db/models/activeSyncedCatalog", () => ({
  getAllActiveSyncedModels: async () => ({}),
}));
vi.mock("@/lib/providers/modelListingCapability", () => ({
  providerUsesExclusiveSyncedListing: () => false,
}));
vi.mock("@/app/api/v1/models/catalogProviderMaps", () => ({
  buildAliasMaps: () => ({}),
  resolveCanonicalProviderId: (_map: unknown, id: string) => id,
}));
vi.mock("@/app/api/v1/models/catalogSyncedCoverage", () => ({
  buildSyncedModelIdsByCanonicalProvider: () => new Map([["aa", new Set(["first"])]]),
  shouldSuppressStaticModelForExclusiveListing: () => false,
}));
vi.mock("@/app/api/models/liveCatalogAvailability", () => ({
  loadAuthoritativeLiveCatalogs: async () => new Map([["aa", new Set(["other"])]]),
  isModelInLiveCatalog: (_provider: string, model: string, ids: Set<string>) => ids.has(model),
}));

it("matches active provider aliases but respects the authoritative live inventory", async () => {
  const response = await GET(new Request("http://localhost/api/models"));
  expect(await response.json()).toEqual({
    models: [
      {
        provider: "aa",
        model: "first",
        name: "First",
        fullModel: "aa/first",
        alias: "Preferred",
        available: false,
        supportsVision: true,
      },
    ],
  });
});
it("includes inactive providers and falls back to the model ID when listing all models", async () => {
  const response = await GET(new Request("http://localhost/api/models?all=true"));
  expect(await response.json()).toMatchObject({
    models: [
      { fullModel: "aa/first", available: false },
      { fullModel: "disabled/second", alias: "second", available: true },
    ],
  });
});
