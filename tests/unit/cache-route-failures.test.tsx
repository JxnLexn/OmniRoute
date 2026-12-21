// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";

import * as entries from "@/app/api/cache/entries/route";
import * as stats from "@/app/api/cache/stats/route";

vi.mock("@/shared/utils/apiAuth", () => ({ isAuthenticated: async () => true }));

vi.mock("@/lib/db/semanticCache", () => ({
  listSemanticCacheEntries: () => {
    throw new Error("listing failed");
  },
  deleteSemanticCacheByModel: () => {
    throw "deletion failed";
  },
}));

vi.mock("@/lib/semanticCache", () => ({
  getMemoryCacheStats: () => {
    throw new Error("stats failed");
  },
  clearMemoryCache: () => {
    throw "clearing failed";
  },
}));

for (const [path, method, handler, message] of [
  ["entries", "GET", entries.GET, "Error: listing failed"],
  ["entries?model=example", "DELETE", entries.DELETE, "deletion failed"],
  ["stats", "GET", stats.GET, "Error: stats failed"],
  ["stats", "DELETE", stats.DELETE, "clearing failed"],
] as const) {
  test(`${method} cache/${path} returns the cache failure as a JSON error`, async () => {
    const request = new NextRequest(`http://localhost/api/cache/${path}`, { method });
    const response = await handler(request);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: message });
  });
}
