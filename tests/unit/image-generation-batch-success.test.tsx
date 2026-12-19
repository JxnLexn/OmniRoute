import { afterEach, expect, it, vi } from "vitest";
import { saveCallLog } from "@/lib/usageDb";
import { handleHyperbolicImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/hyperbolic.ts";
import { handleSDWebUIImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/sdWebUI.ts";
import { handleImagen3ImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/imagen3.ts";
import { handleComfyUIImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/comfyUI.ts";

vi.mock("@/lib/usageDb", () => ({ saveCallLog: vi.fn() }));
vi.mock("../../open-sse/utils/comfyuiClient.ts", () => ({
  submitComfyWorkflow: async () => "task",
  pollComfyResult: async () => ({}),
  extractComfyOutputFiles: () => [{ filename: "a" }, { filename: "b" }],
  fetchComfyOutput: async (_url: string, name: string) => {
    vi.setSystemTime(1250);
    return Buffer.from(name);
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const prompt = "test pattern";
const pair = ["YQ==", "Yg=="].map((b64_json) => ({ b64_json, revised_prompt: prompt }));
const batchProviders = [
  {
    provider: "hyperbolic",
    run: handleHyperbolicImageGeneration,
    payload: { images: [{ image: "YQ==" }, { image: "Yg==" }] },
  },
  { provider: "sdwebui", run: handleSDWebUIImageGeneration, payload: { images: ["YQ==", "Yg=="] } },
];

it.each([
  ...batchProviders.map((entry) => ({ ...entry, expected: pair, created: 3 })),
  {
    provider: "comfyui",
    run: handleComfyUIImageGeneration,
    payload: {},
    expected: pair,
    created: 3,
  },
  {
    provider: "imagen3",
    run: handleImagen3ImageGeneration,
    payload: { created: 42, data: [{ url: "result" }] },
    expected: [{ url: "result" }],
    created: 42,
  },
  {
    provider: "imagen3",
    run: handleImagen3ImageGeneration,
    payload: { created: 0, images: [{ b64_json: "YQ==" }, { image: "Yg==" }] },
    expected: pair,
    created: 3,
  },
  ...batchProviders.map((entry) => ({ ...entry, payload: {}, expected: [], created: 3 })),
])(
  "$provider returns the mapped batch and logs its count before the fallback timestamp",
  async ({ provider, run, payload, expected, created }) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1000);
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => {
        vi.setSystemTime(1250);
        return payload;
      },
    }));
    const save = vi.mocked(saveCallLog);
    save.mockImplementation(async () => {
      vi.setSystemTime(3100);
    });
    const result = await run({
      model: "model",
      provider,
      providerConfig: { baseUrl: "https://example.invalid" },
      body: { prompt },
      credentials: {},
      log: undefined,
    });
    expect(result).toStrictEqual({ success: true, data: { created, data: expected } });
    expect(save).toHaveBeenCalledOnce();
    const [entry, metadataOnly = false] = save.mock.calls[0];
    expect(metadataOnly).toBe(false);
    expect({ ...entry, requestBody: entry.requestBody ?? null }).toStrictEqual({
      method: "POST",
      path: "/v1/images/generations",
      status: 200,
      model: provider + "/model",
      provider,
      duration: 250,
      requestBody: null,
      responseBody: { images_count: expected.length },
    });
  }
);
