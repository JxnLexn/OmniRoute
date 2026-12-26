import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import { resolveSystemOneTarget } from "../../open-sse/config/systemOneRegistry.ts";
import {
  openAiDecisionsRequestSchema,
  resolveOpenAiDecisionModel,
} from "../../open-sse/services/decision/native/openaiDecisions.ts";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/usageDb")
      return {
        url: "data:text/javascript,export async function saveCallLog(){}",
        shortCircuit: true,
      };
    return next(specifier, context);
  },
});
const { handleOpenAiDecisionsProxy } = await import("../../open-sse/handlers/openaiDecisions.ts");
const { handleSystemOneProxy } = await import("../../open-sse/handlers/systemOne.ts");
hook.deregister();

test("decision responses include accounting latency and preserve endpoint cost and cache rules", async (t) => {
  let now = 100;
  t.mock.method(Date, "now", () => now);
  const credentials = { apiKey: "test" };
  const recordUsage = async () => {
    await Promise.resolve();
    now += 37;
  };
  const openAiBody = openAiDecisionsRequestSchema.parse({
    model: "openai/gpt-6-luna",
    input: "sample",
    questions: [{ type: "predicate", name: "short", instructions: "Is the input short?" }],
  });
  const usage = { input_tokens: 2, output_tokens: 1, cost: 0.125 };
  const nativeData = { answers: [{ value: true }], usage };
  const native = await handleOpenAiDecisionsProxy({
    path: "/v1/decisions",
    body: openAiBody,
    model: resolveOpenAiDecisionModel(openAiBody.model)!,
    credentials,
    recordUsage,
    transport: async () => Response.json(nativeData),
  });
  const systemData = { model: "jev-1.14", answers: { short: true }, usage };
  const system = await handleSystemOneProxy({
    path: "/v1/systemone",
    target: resolveSystemOneTarget("jev-latest")!,
    body: { state: "sample", questions: { short: {} } },
    credentials,
    recordUsage,
    fetchImpl: async () => Response.json(systemData),
  });
  for (const res of [native, system]) {
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/json");
    assert.equal(res.headers.get("x-omniroute-latency-ms"), "37");
    assert.ok(res.headers.get("x-omniroute-request-id"));
  }
  assert.notEqual(
    native.headers.get("x-omniroute-request-id"),
    system.headers.get("x-omniroute-request-id")
  );
  assert.equal(native.headers.get("cache-control"), "no-store");
  assert.equal(system.headers.get("cache-control"), null);
  assert.equal(native.headers.get("x-omniroute-response-cost"), "0.0000000000");
  assert.equal(system.headers.get("x-omniroute-response-cost"), "0.1250000000");
  assert.equal(await native.text(), JSON.stringify(nativeData));
  assert.equal(await system.text(), JSON.stringify(systemData));
});
