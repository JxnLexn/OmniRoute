// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { handleMinimaxImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/minimax.ts";

vi.mock("../../open-sse/handlers/imageResult.ts", () => ({
  saveCallLog: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

function generate(payload: unknown) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(payload)));
  return handleMinimaxImageGeneration({
    provider: "minimax",
    model: "image-01",
    providerConfig: { baseUrl: "https://media.invalid" },
    body: { prompt: "clouds" },
    credentials: {},
  });
}

it.each([
  null,
  { data: null },
  { data: {} },
  { data: { image_urls: "one.png" } },
  { data: { image_urls: [] } },
])("reports missing images for %j", async (payload) => {
  await expect(generate(payload)).resolves.toEqual({
    success: false,
    status: 502,
    error: "No images returned from MiniMax",
  });
});

it("keeps the upstream status message when the image list is absent", async () => {
  await expect(generate({ base_resp: { status_msg: "No output" } })).resolves.toMatchObject({
    status: 502,
    error: "No output",
  });
});

it("preserves image order and pairs every URL with the prompt", async () => {
  const urls = ["https://media.invalid/b.png", "https://media.invalid/a.png"];
  await expect(generate({ data: { image_urls: urls } })).resolves.toMatchObject({
    success: true,
    data: { data: urls.map((url) => ({ url, revised_prompt: "clouds" })) },
  });
});
