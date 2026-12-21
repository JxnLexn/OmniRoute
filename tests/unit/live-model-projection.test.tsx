// @vitest-environment node
import { expect, it, vi } from "vitest";
import { buildNoAuthModelsResponse } from "@/app/api/providers/[id]/models/modelRouteProjection";

const fetchCatalog = vi.hoisted(() => vi.fn());
vi.mock("@/shared/network/safeOutboundFetch", () => ({
  safeOutboundFetch: fetchCatalog,
  SAFE_OUTBOUND_FETCH_PRESETS: { modelsDiscovery: {} },
}));
vi.mock("@/shared/network/outboundUrlGuardPolicy", () => ({
  getProviderOutboundGuard: () => ({}),
}));
vi.mock("@omniroute/open-sse/config/providerRegistry.ts", () => ({
  getRegistryEntry: () => ({ modelsUrl: "https://example.test/models" }),
}));
vi.mock("@omniroute/open-sse/services/modelLifecycle.ts", () => ({
  filterSelectableModels: (_: string, models: unknown[]) => models,
}));
vi.mock("@omniroute/open-sse/services/modelEndpointPolicy.ts", () => ({
  filterChatSelectableModels: vi.fn(),
}));
vi.mock("@/lib/db/settings", () => ({ getSettings: async () => ({ blockedProviders: [] }) }));
vi.mock("@/lib/db/models", () => ({ getModelIsHidden: vi.fn() }));
vi.mock("@/lib/providers/staticModels", () => ({ getStaticModelsForProvider: () => [] }));
vi.mock("@/shared/constants/models", () => ({ getModelsByProviderId: () => [] }));
vi.mock("@/shared/constants/providers", () => ({ NOAUTH_PROVIDERS: {} }));
vi.mock("@/shared/utils/noAuthProviders", () => ({ isProviderBlockedByIdOrAlias: () => false }));
vi.mock("@/app/api/providers/[id]/models/discovery/helpers", () => ({
  mergeLocalCatalogModels: () => [],
}));
vi.mock("@/app/api/providers/[id]/models/discovery/discoveryOutcome", () => ({
  recordDiscoveryOutcome: vi.fn(),
}));

async function project(body: unknown): Promise<unknown> {
  fetchCatalog.mockResolvedValueOnce(Response.json(body));
  return (await buildNoAuthModelsResponse("example", "connection", false, false)).json();
}

it.each(["data", "models"])("normalizes the %s array while skipping invalid IDs", async (key) => {
  expect(
    await project({
      [key]: [
        false,
        { id: 5 },
        { id: " " },
        { id: " a ", display_name: "A", name: "ignored" },
        { id: "b" },
      ],
    })
  ).toMatchObject({
    source: "upstream",
    models: [
      { id: "a", name: "A" },
      { id: "b", name: "b" },
    ],
  });
});
it("distinguishes empty catalogs from malformed payloads", async () => {
  expect(await project({ data: [], models: [{ id: "ignored" }] })).toMatchObject({
    degraded: true,
    error: "EMPTY_CATALOG",
  });
  for (const body of [null, { data: {} }, { models: [{ id: "a" }, null] }]) {
    expect(await project(body)).toMatchObject({
      source: "local_catalog",
      degraded: true,
      error: "UPSTREAM_ERROR",
    });
  }
});
