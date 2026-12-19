// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/providers/bulk/route";

const db = vi.hoisted(() => ({
  getProviderNodeById: vi.fn(),
  getProviderConnections: async () => [],
  createProviderConnection: vi.fn().mockResolvedValue({ id: "created" }),
  isCloudEnabled: async () => false,
}));
vi.mock("@/models", () => db);
vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: () => null }));
vi.mock("@/lib/compliance/index", () => ({
  getAuditRequestContext: () => ({}),
  logAuditEvent: vi.fn(),
}));
vi.mock("@/lib/compliance/providerAudit", () => ({
  getProviderAuditTarget: vi.fn(),
  summarizeProviderConnectionForAudit: vi.fn(),
}));
vi.mock("@/lib/providers/catalog", () => ({ isManagedProviderConnectionId: () => false }));
vi.mock("@/lib/providers/validation", () => ({}));
vi.mock("@/lib/cloudSync", () => ({}));
vi.mock("@/lib/db/settings", () => ({}));
vi.mock("@/lib/db/proxies", () => ({}));
vi.mock("@/shared/utils/apiAuth", () => ({}));
vi.mock("@omniroute/open-sse/utils/proxyFetch.ts", () => ({}));
vi.mock(
  "@omniroute/open-sse/utils/error",
  () => import("@omniroute/open-sse/utils/errorSanitization")
);

beforeEach(() => {
  vi.clearAllMocks();
});
function submit() {
  return POST(
    new Request("https://example.org/api/providers/bulk", {
      method: "POST",
      body: JSON.stringify({
        provider: "openai-compatible-example",
        entries: [{ name: "Example", apiKey: "fixture" }],
        validateKeys: false,
        providerSpecificData: { prefix: "stale", region: "west" },
      }),
    })
  );
}

it("stops before creating a connection if the compatible node is absent", async () => {
  db.getProviderNodeById.mockResolvedValueOnce(null);
  const response = await submit();
  expect(response.status).toBe(404);
  expect(db.createProviderConnection).not.toHaveBeenCalled();
});

it("prefers stored node metadata while preserving unrelated input fields", async () => {
  db.getProviderNodeById.mockResolvedValueOnce({
    name: "Example",
    prefix: "current",
    baseUrl: "https://example.org",
    chatPath: "/chat",
  });
  const response = await submit();
  expect((await response.json()).success).toBe(1);
  expect(db.createProviderConnection).toHaveBeenCalledWith(
    expect.objectContaining({
      providerSpecificData: {
        region: "west",
        prefix: "current",
        baseUrl: "https://example.org",
        nodeName: "Example",
        chatPath: "/chat",
      },
    })
  );
});
