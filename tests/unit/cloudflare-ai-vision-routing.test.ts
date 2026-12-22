import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { z } from "zod";

const dataDir = mkdtempSync(join(tmpdir(), "omniroute-cloudflare-vision-"));
process.env.DATA_DIR = dataDir;
process.env.OMNIROUTE_PLUGINS_DIR = join(dataDir, "plugins");
process.env.APP_LOG_TO_FILE = "false";
process.env.DISABLE_SQLITE_AUTO_BACKUP = "true";

const { handleChatCore } = await import("../../open-sse/handlers/chatCore.ts");
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { VisionBridgeGuardrail } = await import("../../src/lib/guardrails/visionBridge.ts");
const { getResolvedModelCapabilities } = await import("../../src/lib/modelCapabilities.ts");
const { closeCallLogSaves } = await import("../../src/lib/usage/callLogs.ts");

test.after(async () => {
  await closeCallLogSaves();
  resetDbInstance();
  rmSync(dataDir, { recursive: true, force: true });
});

const mistral = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const llama = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const qwen = "@cf/qwen/qwen2.5-coder-32b-instruct";
const content = [
  { type: "text", text: "Describe this image. " },
  {
    type: "image_url",
    image_url: {
      url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO1sAAAAASUVORK5CYII=",
    },
  },
];
const description = "A square pixel";
const log = { debug() {}, info() {}, warn() {}, error() {} };

for (const model of [mistral, llama, qwen]) {
  const expectsVision = model === mistral;

  test(`Cloudflare resolves vision capability for ${model}`, () => {
    assert.equal(
      getResolvedModelCapabilities(`cf/${model}`).supportsVision === true,
      expectsVision
    );
  });

  test(`Cloudflare sends the expected chat content for ${model}`, async (t) => {
    const guardrail = new VisionBridgeGuardrail({
      deps: {
        getSettings: async () => ({
          modalityBridgeVisionEnabled: true,
          modalityBridgeVisionMode: "describe",
          modalityBridgeCacheEnabled: false,
        }),
        resolveComboVisionDecision: async () => "not-combo",
        callVisionModel: async () => description,
      },
    });
    const body = {
      model: `cf/${model}`,
      messages: [{ role: "user", content: structuredClone(content) }],
      stream: false,
    };
    const guardrailResult = await guardrail.preCall(body, { model: body.model, log });
    assert.equal(guardrailResult.block, false);

    const upstream = t.mock.method(globalThis, "fetch", async () =>
      Response.json({
        id: "chatcmpl-cf-vision",
        object: "chat.completion",
        model,
        choices: [
          { index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })
    );
    const result: unknown = await handleChatCore({
      body: guardrailResult.modifiedPayload ?? body,
      modelInfo: { provider: "cloudflare-ai", model, extendedContext: false },
      credentials: { apiKey: "test-key", providerSpecificData: { accountId: "test-account" } },
      clientRawRequest: {
        endpoint: "/v1/chat/completions",
        body,
        headers: new Headers({ accept: "application/json" }),
      },
      log,
      onCredentialsRefreshed: undefined,
      onRequestSuccess: undefined,
      onStreamFailure: undefined,
      onDisconnect: undefined,
      connectionId: undefined,
      userAgent: undefined,
      comboName: undefined,
    });

    assert.partialDeepStrictEqual(result, { success: true });
    assert.equal(upstream.mock.callCount(), 1);
    const [url, options] = upstream.mock.calls[0].arguments;
    assert.equal(
      String(url),
      "https://api.cloudflare.com/client/v4/accounts/test-account/ai/v1/chat/completions"
    );
    const sent = z
      .object({
        model: z.string(),
        messages: z.array(z.object({ content: z.unknown() })).min(1),
      })
      .parse(JSON.parse(String(options?.body)));
    assert.equal(sent.model, model);
    const sentContent = sent.messages[0].content;
    if (expectsVision) {
      assert.deepEqual(sentContent, content);
    } else {
      assert.ok(typeof sentContent === "string");
      assert.match(sentContent, /Describe this image\./);
      assert.match(sentContent, /\[Image 1\]: A square pixel/);
      assert.doesNotMatch(sentContent, /data:image/);
    }
  });
}
