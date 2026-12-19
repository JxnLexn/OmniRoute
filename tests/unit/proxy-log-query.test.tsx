// @vitest-environment node
import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/usage/proxy-logs/route";
import { getProxyLogs } from "@/lib/proxyLogger";

vi.mock("@/lib/proxyLogger", () => ({ getProxyLogs: vi.fn(() => []), clearProxyLogs: vi.fn() }));

it.each([
  [
    "status=timeout&type=http&provider=example&level=combo&search=slow+request&limit=015",
    {
      status: "timeout",
      type: "http",
      provider: "example",
      level: "combo",
      search: "slow request",
      limit: 15,
    },
  ],
  ["provider=&search=&limit=&extra=value", {}],
  ["status=ok&status=error&limit=0", { status: "ok", limit: 0 }],
])("forwards the recognized proxy log filters from %s", async (query, expected) => {
  const result = await GET(new Request("http://localhost/api/usage/proxy-logs?" + query));
  expect(result.status).toBe(200);
  expect(getProxyLogs).toHaveBeenLastCalledWith(expected);
  expect(await result.json()).toEqual([]);
});
