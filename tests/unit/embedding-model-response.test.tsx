// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/settings/qdrant/embedding-models/route";

vi.mock("@/shared/utils/apiAuth", () => ({ isAuthenticated: () => true }));
vi.mock("@/lib/db/providers", () => ({
  getProviderConnections: () => [{ provider: "openrouter", apiKey: "fixture" }],
}));
vi.mock("@/shared/constants/providers", () => ({ providerAllowsOptionalApiKey: () => false }));
vi.mock(
  "@omniroute/open-sse/utils/error.ts",
  () => import("@omniroute/open-sse/utils/errorSanitization")
);
vi.mock("@omniroute/open-sse/config/embeddingRegistry.ts", () => ({
  getAllEmbeddingModels: () => [],
  EMBEDDING_PROVIDERS: { openrouter: { models: [{ id: "base", name: "Base", dimensions: 128 }] } },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

async function list(response: Response) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  const result = await GET(
    new NextRequest("https://example.org/api/settings/qdrant/embedding-models")
  );
  expect(result.status).toBe(200);
  return (await result.json()).models;
}

it("filters malformed rows and keeps the first live label over registry duplicates", async () => {
  const models = await list(
    Response.json({
      data: [
        null,
        { id: 5 },
        { id: " " },
        { id: " z " },
        { id: "base", name: "Live" },
        { id: "base", name: "Duplicate" },
      ],
    })
  );
  expect(models).toEqual([
    { value: "openrouter/base", label: "openrouter/base - Live" },
    { value: "openrouter/z", label: "openrouter/z - z" },
  ]);
});

it("retains configured registry entries for malformed JSON or a non-array response field", async () => {
  for (const response of [new Response("{"), Response.json({ data: { id: "invalid" } })]) {
    expect(await list(response)).toEqual([
      { value: "openrouter/base", label: "openrouter/base - Base (128d)" },
    ]);
  }
});
