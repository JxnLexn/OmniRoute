// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/v1/alpha/search/route";
import { getCallLogApiKeyContext } from "@/lib/usage/callLogApiKeyContext";

const mocks = vi.hoisted(() => ({ getSettings: vi.fn(), select: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/db/settings", () => ({ getSettings: mocks.getSettings }));
vi.mock("@/middleware/promptInjectionGuard", () => ({
  withInjectionGuard: (handler: unknown) => handler,
}));
vi.mock("@/shared/utils/apiKeyPolicy", () => ({ enforceApiKeyPolicy: () => ({}) }));
vi.mock("@/sse/services/keyConnectionScope", () => ({
  resolveKeyConnectionScope: () => ({ allowedConnections: null }),
  keyAdmitsKeylessProviders: () => true,
  withoutKeyScopeBlocked: (value: unknown) => value,
}));
vi.mock("@/sse/services/auth", () => ({ getProviderCredentialsWithQuotaPreflight: mocks.select }));
vi.mock("@omniroute/open-sse/config/searchRegistry.ts", () => ({
  selectProvider: () => ({ id: "primary", maxMaxResults: 10 }),
  getSearchProvider: () => ({ id: "duckduckgo-free", maxMaxResults: 10 }),
}));
vi.mock("@omniroute/open-sse/handlers/search.ts", () => ({ handleSearch: mocks.search }));
vi.mock("@omniroute/open-sse/handlers/search/reportedCost.ts", () => ({
  recordSearchUsageCost: vi.fn(),
}));
vi.mock("@/lib/usage/specialtyRequestAccounting", () => ({ recordSpecialtyRequestUsage: vi.fn() }));
vi.mock("@omniroute/open-sse/utils/error.ts", () => ({}));

beforeEach(() => {
  vi.clearAllMocks();
});
function search() {
  return POST(
    new Request("https://example.org/v1/alpha/search", {
      method: "POST",
      body: JSON.stringify({ commands: { search_query: [{ q: "example" }] } }),
    })
  );
}
it("does not contact either provider when both are blocked", async () => {
  mocks.getSettings.mockResolvedValueOnce({ blockedProviders: ["primary", "duckduckgo-free"] });
  expect((await search()).status).toBe(400);
  expect(mocks.select).not.toHaveBeenCalled();
  expect(mocks.search).not.toHaveBeenCalled();
});

it("retains the selected connection in the usage context when settings are unavailable", async () => {
  mocks.getSettings.mockRejectedValueOnce(new Error("unavailable"));
  mocks.select.mockResolvedValueOnce({ connectionId: "sample" });
  let connectionId: string | null | undefined;
  mocks.search.mockImplementationOnce(() => {
    connectionId = getCallLogApiKeyContext()?.connectionId;
    return { success: true, data: { provider: "primary", results: [] } };
  });
  expect((await search()).status).toBe(200);
  expect(connectionId).toBe("sample");
});
