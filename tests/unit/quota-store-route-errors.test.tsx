// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { GET, PUT } from "@/app/api/settings/quota-store/route";

const store = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn(), reset: vi.fn() }));
vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/settings", () => store);
vi.mock("@/lib/quota/QuotaStore", () => ({ resetQuotaStoreSingleton: store.reset }));
vi.mock("@/lib/compliance/index", () => ({}));
const url = "http://localhost/api/settings/quota-store";
beforeEach(() => {
  vi.resetAllMocks();
});

it("returns only a configuration flag for a stored Redis URL", async () => {
  store.getSettings.mockResolvedValue({
    quotaStore: { driver: "redis", redisUrl: "redis://example.invalid" },
  });
  const response = await GET(new Request(url));
  expect(await response.json()).toEqual({
    driver: "redis",
    redisUrlConfigured: true,
    redisUrl: null,
  });
});

for (const [action, handler, method, operation] of [
  ["read", GET, "GET", store.getSettings],
  ["update", PUT, "PUT", store.updateSettings],
] as const) {
  it.each([
    [new Error("unavailable"), "unavailable"],
    ["unexpected", `Failed to ${action} quota store settings`],
  ] as const)(`${action} handles %s`, async (failure, message) => {
    operation.mockRejectedValueOnce(failure);
    const response = await handler(
      new Request(url, {
        method,
        body: method === "PUT" ? JSON.stringify({ driver: "sqlite" }) : undefined,
      })
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: { message } });
    expect(store.reset).not.toHaveBeenCalled();
  });
}
it.each(["{", "[]"])("rejects invalid input %s before storage", async (body) => {
  const response = await PUT(new Request(url, { method: "PUT", body }));
  expect(response.status).toBe(400);
  expect(store.updateSettings).not.toHaveBeenCalled();
});
