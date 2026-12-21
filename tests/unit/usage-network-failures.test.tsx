// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { fetchJinaQuota } from "../../open-sse/services/jinaQuotaFetcher.ts";
import { getJinaUsage } from "../../open-sse/services/usage/jina.ts";
import {
  buildMegabrainUsageResult,
  getMegabrainUsage,
} from "../../open-sse/services/usage/megabrain.ts";

vi.mock("../../open-sse/services/jinaQuotaFetcher.ts", () => ({ fetchJinaQuota: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([new Error("offline"), "offline"])("reports Jina quota failures for %s", async (reason) => {
  vi.mocked(fetchJinaQuota).mockRejectedValueOnce(reason);
  expect(await getJinaUsage("test-connection")).toEqual({ message: "Jina usage error: offline" });
});

it.each([new Error("offline"), "offline"])(
  "reports MegaBrain request failures for %s",
  async (reason) => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValueOnce(reason));
    expect(await getMegabrainUsage("test")).toEqual({
      message: "MegaBrain usage request failed: offline",
    });
  }
);

it("keeps valid MegaBrain limits alongside malformed entries", () => {
  const { quotas } = buildMegabrainUsageResult({
    limits: [null, "invalid", { id: 12 }, { id: "weekly", usedPct: 25 }],
  });
  expect(Object.keys(quotas)).toEqual(["weekly"]);
  expect(quotas.weekly).toMatchObject({ used: 25, remaining: 75 });
});
