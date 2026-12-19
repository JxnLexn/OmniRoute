import { afterEach, expect, it, vi } from "vitest";

import { invalidateProxyCache, resolveProxy } from "../../../open-sse/utils/networkProxy.ts";

const readConfig = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/settings", () => ({ getProxyConfig: readConfig }));

afterEach(() => {
  invalidateProxyCache();
  readConfig.mockReset();
  vi.unstubAllEnvs();
});

it("retains structured provider settings and uses global settings for other providers", async () => {
  const provider = { host: "provider.example", port: 8080 };
  const global = { host: "global.example", port: 8081 };
  readConfig.mockResolvedValue({ global, providers: { alpha: provider } });
  expect(await resolveProxy("alpha")).toBe(provider);
  expect(await resolveProxy("beta")).toBe(global);
  expect(readConfig).toHaveBeenCalledTimes(1);
});

it("refreshes cached values only after invalidation within the cache lifetime", async () => {
  readConfig
    .mockResolvedValueOnce({ global: "http://first.example", providers: {} })
    .mockResolvedValueOnce({ global: "http://second.example", providers: {} });
  expect(await resolveProxy("alpha")).toBe("http://first.example");
  expect(await resolveProxy("alpha")).toBe("http://first.example");
  invalidateProxyCache();
  expect(await resolveProxy("alpha")).toBe("http://second.example");
});

it("uses the environment on a failed read without caching the failure", async () => {
  vi.stubEnv("HTTPS_PROXY", "http://fallback.example");
  vi.stubEnv("NO_PROXY", " alpha, BETA ");
  readConfig
    .mockRejectedValueOnce(new Error("unavailable"))
    .mockResolvedValueOnce({ global: null, providers: {} });
  expect(await resolveProxy("other")).toBe("http://fallback.example");
  expect(await resolveProxy("beta")).toBeNull();
  expect(readConfig).toHaveBeenCalledTimes(2);
});
