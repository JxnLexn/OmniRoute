import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

const { mapImageSize } = await import("../../open-sse/translator/image/sizeMapper.ts");
const { handleImageGeneration } = await import("../../open-sse/handlers/imageGeneration.ts");
const { IMAGE_PROVIDERS } = await import("../../open-sse/config/imageRegistry.ts");

test("T42: size mapper converts OpenAI sizes and preserves direct aspect ratios", () => {
  assert.equal(mapImageSize("1024x1024"), "1:1");
  assert.equal(mapImageSize("1792x1024"), "16:9");
  assert.equal(mapImageSize("16:9"), "16:9");
  assert.equal(mapImageSize("333x777"), "1:1");
  assert.equal(mapImageSize(undefined), "1:1");
});

test("T42: Imagen3 requests send mapped aspect_ratio and normalize to OpenAI response shape", async () => {
  const testProviderId = "t42-imagen3";
  const originalProvider = IMAGE_PROVIDERS[testProviderId];
  const originalFetch = globalThis.fetch;
  let aspectRatio: string | undefined;
  const requestSchema = z.object({ aspect_ratio: z.string() });
  const successSchema = z.object({ success: z.literal(true) });

  IMAGE_PROVIDERS[testProviderId] = {
    id: testProviderId,
    baseUrl: "https://example.com/imagen3",
    authType: "apikey",
    authHeader: "bearer",
    format: "imagen3",
    models: [{ id: "test-model", name: "Test Imagen3" }],
    supportedSizes: ["1024x1024", "1792x1024", "16:9"],
  };

  globalThis.fetch = async (_url: RequestInfo | URL, options: RequestInit = {}) => {
    assert.ok(typeof options.body === "string");
    aspectRatio = requestSchema.parse(JSON.parse(options.body)).aspect_ratio;
    return new Response(
      JSON.stringify({
        images: [{ image: "ZmFrZS1pbWFnZS1iYXNlNjQ=" }],
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  try {
    const resultLandscape: unknown = await handleImageGeneration({
      body: {
        model: `${testProviderId}/test-model`,
        prompt: "a mountain at sunrise",
        size: "1792x1024",
        n: 1,
      },
      credentials: { apiKey: "test-key" },
      log: { info: () => {}, error: () => {} },
    });

    assert.equal(aspectRatio, "16:9");
    const landscape = successSchema
      .extend({
        data: z.object({
          created: z.number().finite(),
          data: z.array(z.object({ b64_json: z.string() })).min(1),
        }),
      })
      .parse(resultLandscape);
    assert.equal(landscape.data.data[0].b64_json, "ZmFrZS1pbWFnZS1iYXNlNjQ=");

    aspectRatio = undefined;
    const resultDirectRatio: unknown = await handleImageGeneration({
      body: {
        model: `${testProviderId}/test-model`,
        prompt: "portrait photo",
        size: "16:9",
        n: 1,
      },
      credentials: { apiKey: "test-key" },
      log: { info: () => {}, error: () => {} },
    });
    assert.equal(aspectRatio, "16:9");
    successSchema.parse(resultDirectRatio);

    aspectRatio = undefined;
    const resultFallback: unknown = await handleImageGeneration({
      body: {
        model: `${testProviderId}/test-model`,
        prompt: "abstract art",
        size: "333x777",
        n: 1,
      },
      credentials: { apiKey: "test-key" },
      log: { info: () => {}, error: () => {} },
    });
    assert.equal(aspectRatio, "1:1");
    successSchema.parse(resultFallback);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalProvider) {
      IMAGE_PROVIDERS[testProviderId] = originalProvider;
    } else {
      delete IMAGE_PROVIDERS[testProviderId];
    }
  }
});
