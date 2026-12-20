import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { z } from "zod";
import {
  captureMediaRequest,
  mockMediaPolling,
  assertMediaError,
} from "../helpers/dashscopeMedia.ts";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "omniroute-qwen-token-plan-media-"));

const { IMAGE_PROVIDERS, parseImageModel } = await import("../../open-sse/config/imageRegistry.ts");
const { VIDEO_PROVIDERS, parseVideoModel } = await import("../../open-sse/config/videoRegistry.ts");
const { resolveProviderServiceKinds } = await import("../../open-sse/config/mediaServiceKinds.ts");
const { handleImageGeneration } = await import("../../open-sse/handlers/imageGeneration.ts");
const { handleVideoGeneration } = await import("../../open-sse/handlers/videoGeneration.ts");
const { resolveAlibabaProviderMediaBaseUrl } =
  await import("../../src/shared/constants/alibabaProviderRegions.ts");

const mediaResult = z.object({
  success: z.literal(true),
  data: z.object({ data: z.array(z.object({ url: z.string() })) }),
});

test("Qwen Cloud Token Plan registers Wan image and HappyHorse video models", () => {
  assert.deepEqual(
    IMAGE_PROVIDERS["qwen-cloud-token-plan"].models.map((model) => model.id),
    ["wan2.7-image", "wan2.7-image-pro"]
  );
  assert.deepEqual(
    VIDEO_PROVIDERS["qwen-cloud-token-plan"].models.map((model) => model.id),
    ["happyhorse-1.1-i2v", "happyhorse-1.1-t2v", "happyhorse-1.1-r2v"]
  );
  assert.deepEqual(parseImageModel("qct/wan2.7-image-pro"), {
    provider: "qwen-cloud-token-plan",
    model: "wan2.7-image-pro",
  });
  assert.deepEqual(parseVideoModel("qct/happyhorse-1.1-t2v"), {
    provider: "qwen-cloud-token-plan",
    model: "happyhorse-1.1-t2v",
  });
  // "tts" comes from the qwen-audio-3.0-tts-plus speech registry entry.
  assert.deepEqual(resolveProviderServiceKinds("qwen-cloud-token-plan", ["llm"]).sort(), [
    "image",
    "llm",
    "tts",
    "video",
  ]);
});

test("Qwen Cloud Token Plan media URLs follow the saved region", () => {
  assert.equal(
    resolveAlibabaProviderMediaBaseUrl("qwen-cloud-token-plan", { region: "global-sg" }),
    "https://token-plan.ap-southeast-1.maas.aliyuncs.com/api/v1"
  );
  assert.equal(
    resolveAlibabaProviderMediaBaseUrl("qwen-cloud-token-plan", {
      region: "china-beijing",
    }),
    "https://token-plan.cn-beijing.maas.aliyuncs.com/api/v1"
  );
});

test("Wan image generation uses the Token Plan multimodal endpoint and normalizes URLs", async () => {
  const originalFetch = globalThis.fetch;
  let captured: ReturnType<typeof captureMediaRequest> | undefined;

  globalThis.fetch = async (url: Parameters<typeof fetch>[0], options: RequestInit = {}) => {
    captured = captureMediaRequest(url, options);
    return Response.json({
      output: {
        choices: [
          {
            message: {
              content: [
                { image: "https://cdn.example.com/wan-1.png" },
                { image: "https://cdn.example.com/wan-2.png" },
              ],
            },
          },
        ],
      },
    });
  };

  try {
    const result: unknown = await handleImageGeneration({
      body: {
        model: "qwen-cloud-token-plan/wan2.7-image-pro",
        prompt: "A watercolor horse",
        size: "2048x2048",
        n: 2,
      },
      credentials: {
        apiKey: "token-plan-key",
        providerSpecificData: { region: "china-beijing" },
      },
      log: null,
    });

    assert.ok(captured);
    assert.equal(
      captured.url,
      "https://token-plan.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation"
    );
    assert.equal(captured.headers.get("authorization"), "Bearer token-plan-key");
    assert.equal(captured.body.model, "wan2.7-image-pro");
    assert.deepEqual(
      z.array(z.object({ content: z.unknown() })).parse(captured.body.input.messages)[0].content,
      [{ text: "A watercolor horse" }]
    );
    assert.deepEqual(captured.body.parameters, { size: "2048*2048", n: 2 });
    assert.deepEqual(
      mediaResult.parse(result).data.data.map((item) => item.url),
      ["https://cdn.example.com/wan-1.png", "https://cdn.example.com/wan-2.png"]
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

async function captureHappyHorseRequest(body: Record<string, unknown>) {
  const originalFetch = globalThis.fetch;
  let captured: ReturnType<typeof captureMediaRequest> | undefined;

  const timer = mockMediaPolling();
  globalThis.fetch = async (url: Parameters<typeof fetch>[0], options: RequestInit = {}) => {
    const stringUrl = String(url);
    if (stringUrl.endsWith("/services/aigc/video-generation/video-synthesis")) {
      captured = captureMediaRequest(url, options);
      return Response.json({ output: { task_id: "happyhorse-task", task_status: "PENDING" } });
    }
    if (stringUrl.endsWith("/tasks/happyhorse-task")) {
      return Response.json({
        output: {
          task_status: "SUCCEEDED",
          video_url: "https://cdn.example.com/happyhorse.mp4",
        },
      });
    }
    throw new Error(`Unexpected URL: ${stringUrl}`);
  };

  try {
    const result = await handleVideoGeneration({
      body,
      credentials: {
        apiKey: "token-plan-key",
        providerSpecificData: { region: "global-sg" },
      },
      log: null,
    });
    assert.ok(captured);
    return { captured, result };
  } finally {
    globalThis.fetch = originalFetch;
    timer.mock.restore();
  }
}

test("HappyHorse T2V uses resolution, ratio, and async Token Plan polling", async () => {
  const { captured, result } = await captureHappyHorseRequest({
    model: "qwen-cloud-token-plan/happyhorse-1.1-t2v",
    prompt: "A horse running through clouds",
    size: "1920x1080",
    duration: 8,
    watermark: false,
  });

  assert.equal(
    captured.url,
    "https://token-plan.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis"
  );
  assert.deepEqual(captured.body.input, { prompt: "A horse running through clouds" });
  assert.deepEqual(captured.body.parameters, {
    resolution: "1080P",
    ratio: "16:9",
    duration: 8,
    watermark: false,
  });
  assert.equal(
    mediaResult.parse(result).data.data[0].url,
    "https://cdn.example.com/happyhorse.mp4"
  );
});

test("HappyHorse I2V maps an image URL to a first-frame media item", async () => {
  const { captured } = await captureHappyHorseRequest({
    model: "qwen-cloud-token-plan/happyhorse-1.1-i2v",
    prompt: "The horse starts running",
    image_url: "https://cdn.example.com/horse.png",
    resolution: "720p",
    aspect_ratio: "16:9",
    duration: 5,
  });

  assert.deepEqual(captured.body.input.media, [
    { type: "first_frame", url: "https://cdn.example.com/horse.png" },
  ]);
  assert.deepEqual(captured.body.parameters, {
    resolution: "720P",
    duration: 5,
  });
});

test("HappyHorse R2V maps reference images in order", async () => {
  const { captured } = await captureHappyHorseRequest({
    model: "qwen-cloud-token-plan/happyhorse-1.1-r2v",
    prompt: "[Image 1] rides beside [Image 2]",
    reference_images: ["https://cdn.example.com/horse.png", "https://cdn.example.com/rider.png"],
    ratio: "4:3",
    duration: 6,
  });

  assert.deepEqual(captured.body.input.media, [
    { type: "reference_image", url: "https://cdn.example.com/horse.png" },
    { type: "reference_image", url: "https://cdn.example.com/rider.png" },
  ]);
  assert.equal(captured.body.parameters.ratio, "4:3");
});

test("HappyHorse I2V and R2V reject missing image input before calling upstream", async () => {
  for (const model of ["happyhorse-1.1-i2v", "happyhorse-1.1-r2v"]) {
    const result = await handleVideoGeneration({
      body: {
        model: `qwen-cloud-token-plan/${model}`,
        prompt: "missing input",
      },
      credentials: { apiKey: "token-plan-key" },
      log: null,
    });

    assert.equal(result.success, false);
    assertMediaError(result, /image input is required/i);
  }
});
