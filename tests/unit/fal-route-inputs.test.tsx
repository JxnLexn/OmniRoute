// @vitest-environment node
import { afterAll, expect, it, vi } from "vitest";

import { DELETE, GET, PUT } from "@/app/api/providers/[id]/fal/route";
import { resetDbInstance } from "@/lib/db/core";
import { getProviderConnectionById } from "@/lib/db/providers";
import { FalClient, FalError } from "@omniroute/open-sse/handlers/fal/client";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/providers", () => ({ getProviderConnectionById: vi.fn() }));
vi.mock("@/lib/db/fal", () => ({}));
vi.mock("@/lib/db/settings", () => ({ resolveProxyForConnection: async () => ({ proxy: null }) }));
vi.mock("@/lib/fal/runtime", () => ({}));
vi.mock("@/shared/utils/featureFlags", () => ({ isFalNativeEnabled: () => true }));

vi.mock("@omniroute/open-sse/utils/proxyFetch", () => ({}));
afterAll(() => {
  resetDbInstance();
});

const url = "http://localhost/api/providers/demo/fal";
const route = { params: Promise.resolve({ id: "demo" }) };

it("preserves the retry delay on a rate-limited lookup", async () => {
  vi.mocked(getProviderConnectionById).mockRejectedValueOnce(new FalError("Busy", 429, "15"));
  const response = await GET(new Request(url), route);
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("15");
});

it("maps a registration timeout to 504", async () => {
  vi.mocked(getProviderConnectionById).mockRejectedValueOnce(
    Object.assign(new Error("Timed out"), { name: "TimeoutError" })
  );
  expect((await PUT(new Request(url, { method: "PUT" }), route)).status).toBe(504);
});

it("uses the fallback status for a non-Error deletion failure", async () => {
  vi.mocked(getProviderConnectionById).mockRejectedValueOnce("Unavailable");
  expect((await DELETE(new Request(url, { method: "DELETE" }), route)).status).toBe(400);
});

it("validates an empty endpoint instead of starting discovery", async () => {
  const discover = vi
    .spyOn(FalClient.prototype, "discover")
    .mockRejectedValue(new FalError("Unexpected discovery", 502));
  try {
    vi.mocked(getProviderConnectionById).mockResolvedValueOnce({
      id: "demo",
      provider: "fal-ai",
      apiKey: "fixture",
    });
    const response = await GET(new Request(url + "?endpoint_id="), route);
    expect(response.status).toBe(400);
    expect(discover).not.toHaveBeenCalled();
  } finally {
    discover.mockRestore();
  }
});
