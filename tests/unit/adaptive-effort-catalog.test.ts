import assert from "node:assert/strict";
import { test } from "node:test";
import { wireAdaptiveEffort } from "@omniroute/open-sse/handlers/chatCore/adaptiveEffortWiring.ts";
import { FORMATS } from "@omniroute/open-sse/translator/formats.ts";

const model = "catalog-test-model";
function context(supportedThinkingEfforts: unknown, catalogModel = model) {
  return {
    provider: "codex",
    model,
    targetFormat: FORMATS.OPENAI_RESPONSES,
    rawBody: undefined,
    codexThinking: { model: catalogModel, supportedThinkingEfforts },
  };
}

test("Responses clamps a short string request to the nearest supported effort without changing the source", () => {
  const body = Object.freeze({
    instructions: "Be concise",
    input: "list the files",
    reasoning_effort: "auto",
    reasoning: Object.freeze({ summary: "brief" }),
  });
  assert.deepEqual(wireAdaptiveEffort(body, context([null, "high", 42, "medium"])), {
    instructions: body.instructions,
    input: body.input,
    reasoning: { summary: "brief", effort: "medium" },
  });
});

test("Responses ignores auto support advertised for a different model", () => {
  const body = { input: "list the files", reasoning: { effort: "auto" } };
  assert.strictEqual(wireAdaptiveEffort(body, context(["auto"])), body);
  assert.deepEqual(wireAdaptiveEffort(body, context(["auto"], "other")).reasoning, {
    effort: "low",
  });
});

test("Responses resolves long input locally when the catalog effort list is malformed", () => {
  const body = { input: "x".repeat(20000), reasoning: { effort: "auto" } };
  assert.equal(wireAdaptiveEffort(body, context("auto")).reasoning.effort, "high");
});

test("Responses retains the resolved effort when no catalog entry is usable", () => {
  const body = { input: "list the files", reasoning: { effort: "auto" } };
  assert.equal(wireAdaptiveEffort(body, context([false, null, {}])).reasoning.effort, "low");
});

test("Responses leaves an explicit nested effort untouched even with a conflicting flat auto marker", () => {
  const body = { input: "list the files", reasoning: { effort: "high" }, reasoning_effort: "auto" };
  assert.strictEqual(wireAdaptiveEffort(body, context(["medium"])), body);
});
