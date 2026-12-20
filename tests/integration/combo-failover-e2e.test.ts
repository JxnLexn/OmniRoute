/**
 * tests/integration/combo-failover-e2e.test.ts
 *
 * End-to-end combo routing scenarios that the existing suite left uncovered:
 *   1. A 3-target priority chain that walks past TWO failing targets
 *      (500 then 503) to succeed on the third — the existing suite only
 *      exercised a 2-target (single-hop) failover.
 *   2. A `strategy:"auto"` combo dispatched end-to-end (request → scored
 *      selection → real upstream fetch → 200), closing the gap where auto was
 *      only exercised at the UI layer.
 *   3. A per-target timeout (targetTimeoutMs) on the first target failing over
 *      to a healthy second target — timeout-driven failover had zero coverage.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

import { createChatPipelineHarness } from "./_chatPipelineHarness.ts";

const harness = await createChatPipelineHarness("combo-failover-e2e");
const {
  BaseExecutor,
  buildClaudeResponse,
  buildGeminiResponse,
  buildOpenAIResponse,
  buildRequest,
  combosDb,
  handleChat,
  resetStorage,
  seedConnection,
} = harness;

test.beforeEach(async () => {
  BaseExecutor.RETRY_CONFIG.delayMs = 0;
  await resetStorage();
});

test.afterEach(async () => {
  BaseExecutor.RETRY_CONFIG.delayMs = harness.originalRetryDelayMs;
  await resetStorage();
});

test.after(async () => {
  await harness.cleanup();
});

const chatResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })),
});

function body(model: string, content = `Route ${model}`) {
  return { model, stream: false, messages: [{ role: "user", content }] };
}

test("priority combo walks a 3-target chain: 500 → 503 → success", async () => {
  await seedConnection("openai", { apiKey: "sk-openai-3way" });
  await seedConnection("claude", { apiKey: "sk-claude-3way" });
  await seedConnection("gemini", { apiKey: "sk-gemini-3way" });
  await combosDb.createCombo({
    name: "router-3way",
    strategy: "priority",
    config: { maxRetries: 0, retryDelayMs: 0, fallbackDelayMs: 0 },
    models: ["openai/gpt-4o-mini", "claude/claude-sonnet-4-6", "gemini/gemini-2.5-flash"],
  });

  const attempts: string[] = [];
  globalThis.fetch = async (url: RequestInfo | URL) => {
    const target = String(url);
    if (target.includes("/chat/completions")) {
      attempts.push("openai");
      return new Response(JSON.stringify({ error: { message: "primary down" } }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (target.includes("?beta=true")) {
      attempts.push("claude");
      return new Response(JSON.stringify({ error: { message: "secondary overloaded" } }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    }
    attempts.push("gemini");
    return buildGeminiResponse("Third target answered");
  };

  const res = await handleChat(buildRequest({ body: body("router-3way") }));
  const json = chatResponse.parse(await res.json());

  assert.equal(res.status, 200, "request must succeed on the 3rd target");
  assert.deepEqual(
    attempts,
    ["openai", "claude", "gemini"],
    "all three targets attempted in order"
  );
  assert.equal(json.choices[0].message.content, "Third target answered");
});

test("priority combo fails over when the first target exceeds its per-target timeout", async (t) => {
  await seedConnection("openai", { apiKey: "sk-openai-timeout" });
  await seedConnection("claude", { apiKey: "sk-claude-timeout" });
  const targetTimeoutMs = 997;
  await combosDb.createCombo({
    name: "router-timeout",
    strategy: "priority",
    config: { maxRetries: 0, retryDelayMs: 0, fallbackDelayMs: 0, targetTimeoutMs },
    models: ["openai/gpt-4o-mini", "claude/claude-sonnet-4-6"],
  });

  // Fire the first deadline after its fetch starts, even when dispatch setup is slow.
  const realSetTimeout = globalThis.setTimeout;
  let expireFirstTarget: (() => void) | undefined;
  t.mock.method(
    globalThis,
    "setTimeout",
    <Args extends unknown[]>(
      callback: (...args: Args) => void,
      delay?: number,
      ...timerArgs: Args
    ) => {
      if (delay !== targetTimeoutMs || expireFirstTarget)
        return realSetTimeout(callback, delay, ...timerArgs);
      expireFirstTarget = () => callback(...timerArgs);
      return realSetTimeout(expireFirstTarget, 30_000);
    }
  );

  const attempts: string[] = [];
  let primaryAborted = false;
  globalThis.fetch = async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const target = String(url);
    if (target.includes("/chat/completions")) {
      attempts.push("openai");
      // Hang until the combo's per-target timeout aborts us via the signal.
      return await new Promise<Response>((_resolve, reject) => {
        const signal = init.signal;
        assert.ok(signal && !signal.aborted);
        signal.addEventListener(
          "abort",
          () => {
            primaryAborted = true;
            reject(signal.reason);
          },
          { once: true }
        );
        assert.ok(expireFirstTarget);
        expireFirstTarget();
      });
    }
    attempts.push("claude");
    return buildClaudeResponse("Recovered after timeout");
  };

  const res = await handleChat(buildRequest({ body: body("router-timeout") }));
  const json = chatResponse.parse(await res.json());

  assert.equal(res.status, 200, "must fail over to the second target after the first times out");
  assert.deepEqual(attempts, ["openai", "claude"]);
  assert.ok(primaryAborted, "the deadline aborts the in-flight OpenAI fetch");
  assert.equal(json.choices[0].message.content, "Recovered after timeout");
});

test("auto combo selects and dispatches a scored candidate end-to-end", async () => {
  await seedConnection("openai", { apiKey: "sk-openai-auto" });
  await seedConnection("claude", { apiKey: "sk-claude-auto" });
  await combosDb.createCombo({
    name: "router-auto",
    strategy: "auto",
    config: { maxRetries: 0, retryDelayMs: 0 },
    models: ["openai/gpt-4o-mini", "claude/claude-sonnet-4-6"],
  });

  const seen: string[] = [];
  globalThis.fetch = async (url: RequestInfo | URL) => {
    const target = String(url);
    if (target.includes("?beta=true")) {
      seen.push("claude");
      return buildClaudeResponse("Auto chose claude");
    }
    seen.push("openai");
    return buildOpenAIResponse("Auto chose openai");
  };

  const res = await handleChat(buildRequest({ body: body("router-auto") }));
  const json = chatResponse.parse(await res.json());

  assert.equal(res.status, 200, "auto combo must dispatch successfully");
  assert.equal(seen.length, 1, "auto selects exactly one target (no needless fan-out)");
  assert.match(json.choices[0].message.content, /Auto chose (openai|claude)/);
});

test("protected priority falls back on structured context overflow without changing messages", async () => {
  await seedConnection("openai", { apiKey: "sk-openai-context" });
  await combosDb.createCombo({
    name: "router-context-fit",
    strategy: "priority",
    config: { maxRetries: 0, retryDelayMs: 0, fallbackDelayMs: 0 },
    models: [
      { kind: "model", model: "openai/gpt-4o-mini", fallbackOnlyOnQuotaExhaustion: true },
      "openai/gpt-4.1",
    ],
  });
  const messages = [
    { role: "system", content: "Preserve this system instruction exactly." },
    { role: "user", content: "lossless-context-marker" },
  ];
  const upstreamRequest = z.looseObject({ model: z.string(), messages: z.array(z.unknown()) });
  const attempts: z.infer<typeof upstreamRequest>[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.ok(typeof init?.body === "string");
    const requestBody = upstreamRequest.parse(JSON.parse(init.body));
    attempts.push(requestBody);
    if (attempts.length === 1) {
      return new Response(
        JSON.stringify({
          error: { message: "Bad Request", code: "context_window_exceeded" },
        }),
        { status: 400, headers: { "content-type": "application/json" } }
      );
    }
    return buildOpenAIResponse("larger-context-ok", "gpt-4.1");
  };
  try {
    const response = await handleChat(
      buildRequest({
        body: { model: "combo/router-context-fit", stream: false, messages },
      })
    );
    assert.equal(response.status, 200);
    assert.equal(attempts.length, 2, "structured overflow must exclude only the first candidate");
    assert.deepEqual(attempts[0].messages, messages);
    assert.deepEqual(attempts[1].messages, messages);
    const { model: firstModel, ...firstPayload } = attempts[0];
    const { model: secondModel, ...secondPayload } = attempts[1];
    assert.notEqual(firstModel, secondModel, "fallback must dispatch the larger target");
    assert.deepEqual(secondPayload, firstPayload, "fallback must preserve every non-model field");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
