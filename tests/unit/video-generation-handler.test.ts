import test, { mock } from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "omniroute-video-"));

const { handleVideoGeneration } = await import("../../open-sse/handlers/videoGeneration.ts");
const { VIDEO_PROVIDERS } = await import("../../open-sse/config/videoRegistry.ts");
const { setPinnedFetchTestOverride } = await import("../../src/shared/network/remoteImageFetch.ts");

const fields = z.record(z.string(), z.unknown());
const workflow = z.object({ prompt: z.record(z.string(), z.object({ inputs: fields })) });
const videoResponse = z.object({
  success: z.literal(true),
  data: z.object({ data: z.array(fields) }),
});
const videoFailure = z.object({ success: z.literal(false), status: z.number(), error: z.string() });

function captureRequest(url: Parameters<typeof fetch>[0], options: RequestInit = {}) {
  return {
    url: String(url),
    headers: new Headers(options.headers),
    body: fields.parse(JSON.parse(String(options.body))),
  };
}

function immediateTimeout<T extends unknown[]>(
  callback: (...args: T) => void,
  _ms: number,
  ...args: T
) {
  if (typeof callback === "function") callback(...args);
  return 0;
}

test("handleVideoGeneration rejects invalid model strings", async () => {
  const result = await handleVideoGeneration({
    body: { model: "invalid-video-model", prompt: "x" },
    credentials: null,
    log: null,
  });

  const failure = videoFailure.parse(result);
  assert.equal(failure.status, 400);
  assert.match(failure.error, /Invalid video model/);
});

test("handleVideoGeneration treats unknown provider prefixes as invalid video models", async () => {
  const result = await handleVideoGeneration({
    body: { model: "mystery/model-1", prompt: "x" },
    credentials: null,
    log: null,
  });

  const failure = videoFailure.parse(result);
  assert.equal(failure.status, 400);
  assert.match(failure.error, /Invalid video model: mystery\/model-1/);
});

test("handleVideoGeneration routes SD WebUI payloads and normalizes mp4 output", async () => {
  const originalFetch = globalThis.fetch;
  let captured: ReturnType<typeof captureRequest> | undefined;

  globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
    captured = captureRequest(...args);

    return new Response(
      JSON.stringify({
        video: "bXA0LWJhc2U2NA==",
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "sdwebui/animatediff-webui",
        prompt: "ocean wave",
        negative_prompt: "low quality",
        size: "640x360",
        steps: 30,
        cfg_scale: 8,
        frames: 24,
        fps: 12,
      },
      credentials: null,
      log: null,
    });

    assert.ok(captured);
    assert.equal(captured.url, "http://localhost:7860/animatediff/v1/generate");
    assert.deepEqual(captured.body, {
      prompt: "ocean wave",
      negative_prompt: "low quality",
      width: 640,
      height: 360,
      steps: 30,
      cfg_scale: 8,
      frames: 24,
      fps: 12,
    });
    const videos = videoResponse.parse(result).data.data;
    assert.deepEqual(videos, [{ b64_json: "bXA0LWJhc2U2NA==", format: "mp4" }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleVideoGeneration polls KIE market tasks and returns video URLs", async () => {
  const originalFetch = globalThis.fetch;
  let createBody: unknown;
  let pollUrl = "";

  globalThis.fetch = async (url: Parameters<typeof fetch>[0], options: RequestInit = {}) => {
    const stringUrl = String(url);

    if (stringUrl === "https://api.kie.ai/api/v1/jobs/createTask") {
      createBody = JSON.parse(String(options.body || "{}"));
      return new Response(JSON.stringify({ code: 200, data: { taskId: "kie-video-task" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (stringUrl.startsWith("https://api.kie.ai/api/v1/jobs/recordInfo")) {
      pollUrl = stringUrl;
      return new Response(
        JSON.stringify({
          code: 200,
          data: {
            state: "success",
            resultJson: '{"resultUrls":["https://example.com/kie-video.mp4"]}',
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    throw new Error(`Unexpected URL: ${stringUrl}`);
  };

  try {
    assert.ok(VIDEO_PROVIDERS.kie.models.some((model) => model.id === "kling-3.0/video"));

    const result = await handleVideoGeneration({
      body: {
        model: "kie/kling-3.0/video",
        prompt: "cinematic shot of neon city rain",
      },
      credentials: { apiKey: "kie-key" },
      log: null,
    });

    const creation = z.object({ model: z.string(), input: fields }).parse(createBody);
    assert.equal(creation.model, "kling-3.0/video");
    assert.equal(creation.input.prompt, "cinematic shot of neon city rain");
    assert.match(pollUrl, /taskId=kie-video-task/);
    const videos = videoResponse.parse(result).data.data;
    assert.equal(videos[0].url, "https://example.com/kie-video.mp4");
    assert.equal(videos[0].format, "mp4");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleVideoGeneration executes ComfyUI workflow and returns fetched output files", async () => {
  const originalFetch = globalThis.fetch;
  let promptBody: unknown;

  const timer = mock.method(globalThis, "setTimeout", immediateTimeout);
  globalThis.fetch = async (url: Parameters<typeof fetch>[0], options: RequestInit = {}) => {
    const stringUrl = String(url);

    if (stringUrl === "http://localhost:8188/prompt") {
      promptBody = JSON.parse(String(options.body || "{}"));
      return new Response(JSON.stringify({ prompt_id: "video-1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (stringUrl === "http://localhost:8188/history/video-1") {
      return new Response(
        JSON.stringify({
          "video-1": {
            outputs: {
              7: {
                gifs: [{ filename: "clip.webp", subfolder: "out", type: "output" }],
              },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (stringUrl.includes("/view?")) {
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
    }

    throw new Error(`Unexpected URL: ${stringUrl}`);
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "comfyui/animatediff",
        prompt: "neon car",
        size: "720x480",
        frames: 20,
        fps: 10,
        steps: 12,
        cfg_scale: 6,
      },
      credentials: null,
      log: null,
    });

    const { prompt } = workflow.parse(promptBody);
    assert.equal(
      prompt["4"].inputs.width,
      720,
      "workflow should use parsed width for latent image"
    );
    assert.equal(prompt["4"].inputs.height, 480);
    assert.equal(prompt["4"].inputs.batch_size, 20);
    assert.equal(prompt["7"].inputs.fps, 10);
    const videos = videoResponse.parse(result).data.data;
    assert.deepEqual(videos, [{ b64_json: "AQIDBA==", format: "webp" }]);
  } finally {
    globalThis.fetch = originalFetch;
    timer.mock.restore();
  }
});

test("handleVideoGeneration returns unknown provider when registry lookup disappears after parsing", async () => {
  Object.defineProperty(VIDEO_PROVIDERS, "flakyprovider", {
    configurable: true,
    enumerable: true,
    get() {
      delete VIDEO_PROVIDERS.flakyprovider;
      return {
        id: "flakyprovider",
        baseUrl: "http://localhost:9999",
        authType: "none",
        authHeader: "none",
        format: "comfyui",
        models: [{ id: "ghost-model", name: "Ghost Model" }],
      };
    },
  });

  const result = await handleVideoGeneration({
    body: { model: "flakyprovider/ghost-model", prompt: "x" },
    credentials: null,
    log: null,
  });

  const failure = videoFailure.parse(result);
  assert.equal(failure.status, 400);
  assert.match(failure.error, /Unknown video provider: flakyprovider/);
});

test("handleVideoGeneration rejects unsupported provider formats", async () => {
  const originalProvider = VIDEO_PROVIDERS.fakeprovider;

  VIDEO_PROVIDERS.fakeprovider = {
    id: "fakeprovider",
    baseUrl: "http://localhost:9999",
    authType: "none",
    authHeader: "none",
    format: "custom-video",
    models: [{ id: "broken-model", name: "Broken Model" }],
  };

  try {
    const result = await handleVideoGeneration({
      body: { model: "fakeprovider/broken-model", prompt: "x" },
      credentials: null,
      log: null,
    });

    const failure = videoFailure.parse(result);
    assert.equal(failure.status, 400);
    assert.match(failure.error, /Unsupported video format: custom-video/);
  } finally {
    if (originalProvider) {
      VIDEO_PROVIDERS.fakeprovider = originalProvider;
    } else {
      delete VIDEO_PROVIDERS.fakeprovider;
    }
  }
});

test("handleVideoGeneration normalizes SD WebUI image arrays and applies default dimensions", async () => {
  const originalFetch = globalThis.fetch;
  const logEntries: unknown[][] = [];
  let captured: ReturnType<typeof captureRequest> | undefined;

  globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
    captured = captureRequest(...args);

    return new Response(
      JSON.stringify({
        images: ["ZnJhbWUtMQ==", { image: "ZnJhbWUtMg==" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "sdwebui/animatediff-webui",
        prompt: "forest path",
      },
      credentials: null,
      log: {
        info: (...args: unknown[]) => logEntries.push(["info", ...args]),
        error: (...args: unknown[]) => logEntries.push(["error", ...args]),
      },
    });

    assert.ok(captured);
    assert.equal(captured.url, "http://localhost:7860/animatediff/v1/generate");
    assert.deepEqual(captured.body, {
      prompt: "forest path",
      negative_prompt: "",
      width: 512,
      height: 512,
      steps: 20,
      cfg_scale: 7,
      frames: 16,
      fps: 8,
    });
    const videos = videoResponse.parse(result).data.data;
    assert.deepEqual(videos, [
      { b64_json: "ZnJhbWUtMQ==", format: "mp4" },
      { b64_json: "ZnJhbWUtMg==", format: "mp4" },
    ]);
    assert.equal(logEntries[0][0], "info");
    assert.ok(typeof logEntries[0][2] === "string");
    assert.match(logEntries[0][2], /sdwebui\/animatediff-webui \(sdwebui\)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleVideoGeneration returns SD WebUI upstream errors and logs them", async () => {
  const originalFetch = globalThis.fetch;
  const logEntries: unknown[][] = [];

  globalThis.fetch = async () => new Response("provider busy", { status: 503 });

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "sdwebui/animatediff-webui",
        prompt: "storm",
      },
      credentials: null,
      log: {
        info: (...args: unknown[]) => logEntries.push(["info", ...args]),
        error: (...args: unknown[]) => logEntries.push(["error", ...args]),
      },
    });

    const failure = videoFailure.parse(result);
    assert.equal(failure.status, 503);
    assert.equal(failure.error, "provider busy");
    assert.deepEqual(
      logEntries.map((entry) => entry[0]),
      ["info", "error"]
    );
    assert.ok(typeof logEntries[1][2] === "string");
    assert.match(logEntries[1][2], /provider busy/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleVideoGeneration returns provider errors for ComfyUI failures and logs defaults", async () => {
  const originalFetch = globalThis.fetch;
  const logEntries: unknown[][] = [];
  let promptBody: unknown;

  const timer = mock.method(globalThis, "setTimeout", immediateTimeout);
  globalThis.fetch = async (url: Parameters<typeof fetch>[0], options: RequestInit = {}) => {
    const stringUrl = String(url);

    if (stringUrl === "http://localhost:8188/prompt") {
      promptBody = JSON.parse(String(options.body || "{}"));
      return new Response(JSON.stringify({ prompt_id: "video-fail" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (stringUrl === "http://localhost:8188/history/video-fail") {
      return new Response(
        JSON.stringify({
          "video-fail": {
            outputs: {
              7: {
                gifs: [{ filename: "broken.webp", subfolder: "out", type: "output" }],
              },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (stringUrl.includes("/view?")) {
      return new Response("missing output", { status: 500 });
    }

    throw new Error(`Unexpected URL: ${stringUrl}`);
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "comfyui/animatediff",
        prompt: "night drive",
      },
      credentials: null,
      log: {
        info: (...args: unknown[]) => logEntries.push(["info", ...args]),
        error: (...args: unknown[]) => logEntries.push(["error", ...args]),
      },
    });

    const { prompt } = workflow.parse(promptBody);
    assert.equal(prompt["4"].inputs.width, 512);
    assert.equal(prompt["4"].inputs.height, 512);
    assert.equal(prompt["4"].inputs.batch_size, 16);
    assert.equal(prompt["7"].inputs.fps, 8);
    const failure = videoFailure.parse(result);
    assert.equal(failure.status, 502);
    assert.match(failure.error, /ComfyUI fetch output failed \(500\)/);
    assert.deepEqual(
      logEntries.map((entry) => entry[0]),
      ["info", "error"]
    );
    assert.ok(typeof logEntries[1][2] === "string");
    assert.match(logEntries[1][2], /comfyui error/i);
  } finally {
    globalThis.fetch = originalFetch;
    timer.mock.restore();
  }
});

test("handleVideoGeneration submits, polls and downloads Runway text-to-video tasks", async () => {
  const originalFetch = globalThis.fetch;
  const seen: string[] = [];
  let pollCount = 0;

  const timer = mock.method(globalThis, "setTimeout", immediateTimeout);
  // The result download is SSRF-guarded: resolve the CDN host to a public TEST-NET address
  // and route the DNS-pinned connection back to this test's fetch mock.
  const lookup = mock.method(dns.promises, "lookup", async () => [
    { address: "203.0.113.40", family: 4 },
  ]);
  setPinnedFetchTestOverride((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  globalThis.fetch = async (url: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
    const target = String(url);
    seen.push(target);

    if (target === "https://api.dev.runwayml.com/v1/text_to_video") {
      const headers = new Headers(init.headers);
      const body = fields.parse(JSON.parse(String(init.body || "{}")));
      assert.equal(headers.get("authorization"), "Bearer runway-key");
      assert.equal(headers.get("X-Runway-Version"), "2024-11-06");
      assert.equal(body.model, "gen4.5");
      assert.equal(body.promptText, "cinematic sunrise");
      assert.equal(body.ratio, "1280:720");
      assert.equal(body.duration, 6);
      return new Response(JSON.stringify({ id: "task-runway-1" }), { status: 200 });
    }

    if (target === "https://api.dev.runwayml.com/v1/tasks/task-runway-1") {
      pollCount += 1;
      if (pollCount === 1) {
        return new Response(JSON.stringify({ id: "task-runway-1", status: "RUNNING" }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          id: "task-runway-1",
          status: "SUCCEEDED",
          output: ["https://cdn.runway.dev/output-1.mp4"],
        }),
        { status: 200 }
      );
    }

    if (target === "https://cdn.runway.dev/output-1.mp4") {
      return new Response(new Uint8Array([9, 8, 7, 6]), { status: 200 });
    }

    throw new Error(`Unexpected URL: ${target}`);
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "runwayml/gen4.5",
        prompt: "cinematic sunrise",
        size: "1280x720",
        duration: 6,
      },
      credentials: { apiKey: "runway-key" },
      log: null,
    });

    const videos = videoResponse.parse(result).data.data;
    assert.deepEqual(videos, [{ b64_json: "CQgHBg==", format: "mp4" }]);
    assert.deepEqual(seen, [
      "https://api.dev.runwayml.com/v1/text_to_video",
      "https://api.dev.runwayml.com/v1/tasks/task-runway-1",
      "https://api.dev.runwayml.com/v1/tasks/task-runway-1",
      "https://cdn.runway.dev/output-1.mp4",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    timer.mock.restore();
    lookup.mock.restore();
    setPinnedFetchTestOverride(undefined);
  }
});

test("handleVideoGeneration routes Runway image-to-video requests and can return output URLs", async () => {
  const originalFetch = globalThis.fetch;
  let submittedBody: unknown;

  const timer = mock.method(globalThis, "setTimeout", immediateTimeout);
  globalThis.fetch = async (url: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
    const target = String(url);

    if (target === "https://api.dev.runwayml.com/v1/image_to_video") {
      submittedBody = JSON.parse(String(init.body || "{}"));
      return new Response(JSON.stringify({ id: "task-runway-2" }), { status: 200 });
    }

    if (target === "https://api.dev.runwayml.com/v1/tasks/task-runway-2") {
      return new Response(
        JSON.stringify({
          id: "task-runway-2",
          status: "SUCCEEDED",
          output: ["https://cdn.runway.dev/output-2.mp4"],
        }),
        { status: 200 }
      );
    }

    throw new Error(`Unexpected URL: ${target}`);
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "runwayml/gen4_turbo",
        prompt: "make the frame move",
        prompt_image: "https://assets.example.com/frame.png",
        response_format: "url",
        size: "720x1280",
      },
      credentials: { apiKey: "runway-key" },
      log: null,
    });

    assert.deepEqual(submittedBody, {
      model: "gen4_turbo",
      promptText: "make the frame move",
      ratio: "720:1280",
      duration: 5,
      promptImage: "https://assets.example.com/frame.png",
    });
    const videos = videoResponse.parse(result).data.data;
    assert.deepEqual(videos, [{ url: "https://cdn.runway.dev/output-2.mp4", format: "mp4" }]);
  } finally {
    globalThis.fetch = originalFetch;
    timer.mock.restore();
  }
});

test("handleVideoGeneration rejects Runway models that require promptImage", async () => {
  const result = await handleVideoGeneration({
    body: {
      model: "runwayml/gen4_turbo",
      prompt: "animate this",
    },
    credentials: { apiKey: "runway-key" },
    log: null,
  });

  const failure = videoFailure.parse(result);
  assert.equal(failure.status, 400);
  assert.match(failure.error, /requires promptImage/i);
});
test("handleVideoGeneration uses OpenAI-compatible handler for resolved custom video providers", async () => {
  const originalFetch = globalThis.fetch;
  let captured: ReturnType<typeof captureRequest> | undefined;

  globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
    captured = captureRequest(...args);

    return new Response(
      JSON.stringify({
        created: Math.floor(Date.now() / 1000),
        data: [{ url: "https://custom.example.com/video.mp4", format: "mp4" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "custom-provider/super-video",
        prompt: "a cat playing piano",
        duration: 5,
      },
      credentials: {
        apiKey: "custom-video-key",
        providerSpecificData: {
          baseUrl: "https://custom.example.com/v1/videos/generations",
        },
      },
      resolvedProvider: "custom-provider",
      log: null,
    });

    const videos = videoResponse.parse(result).data.data;
    assert.ok(captured);
    assert.equal(captured.url, "https://custom.example.com/v1/videos/generations");
    assert.equal(captured.headers.get("authorization"), "Bearer custom-video-key");
    assert.deepEqual(captured.body, {
      model: "super-video",
      prompt: "a cat playing piano",
      duration: 5,
    });
    assert.deepEqual(videos, [{ url: "https://custom.example.com/video.mp4", format: "mp4" }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleVideoGeneration honors resolvedProvider for bare (prefix-less) custom video models", async () => {
  const originalFetch = globalThis.fetch;
  let captured: ReturnType<typeof captureRequest> | undefined;

  globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
    captured = captureRequest(...args);

    return new Response(
      JSON.stringify({
        created: Math.floor(Date.now() / 1000),
        data: [{ url: "https://custom.example.com/bare.mp4", format: "mp4" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const result = await handleVideoGeneration({
      body: {
        model: "super-video",
        prompt: "a cat playing piano",
        duration: 5,
      },
      credentials: {
        apiKey: "custom-video-key",
        providerSpecificData: {
          baseUrl: "https://custom.example.com/v1/videos/generations",
        },
      },
      resolvedProvider: "custom-provider",
      log: null,
    });

    const videos = videoResponse.parse(result).data.data;
    assert.ok(captured);
    assert.equal(captured.url, "https://custom.example.com/v1/videos/generations");
    assert.equal(captured.headers.get("authorization"), "Bearer custom-video-key");
    assert.deepEqual(captured.body, {
      model: "super-video",
      prompt: "a cat playing piano",
      duration: 5,
    });
    assert.deepEqual(videos, [{ url: "https://custom.example.com/bare.mp4", format: "mp4" }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
