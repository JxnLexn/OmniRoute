/**
 * Issue #2911 — Built-in GitHub Copilot Claude Opus / Gemini models fail.
 *
 * The `github` provider has `format: "openai"` (baseUrl .../chat/completions)
 * and a separate `responsesBaseUrl` (.../responses). A model only routes to the
 * Responses API when it sets `targetFormat: "openai-responses"`.
 *
 * GitHub Copilot's Responses API does NOT serve the Claude/Gemini models, so
 * Claude and Gemini models fail with a 400 on that endpoint.
 *
 * Claude uses the native Messages shim; Gemini uses Chat Completions.
 * Models advertised as Responses-only must keep the Responses route.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { REGISTRY } = await import("../../open-sse/config/providerRegistry.ts");
const { getModelsByProviderId } = await import("../../open-sse/config/providerModels.ts");

function githubModel(id: string) {
  return REGISTRY.github?.models?.find((model) => model.id === id);
}

// Claude/Gemini models that must NOT route through the Responses API.
const MUST_NOT_BE_RESPONSES = [
  "claude-fable-5.1",
  "claude-opus-5",
  "claude-opus-4.8",
  "claude-opus-4.8-fast",
  "claude-sonnet-5",
  "claude-haiku-4.5",
  "gemini-3.8-flash",
  "kimi-k3",
];

for (const id of MUST_NOT_BE_RESPONSES) {
  test(`#2911 github/${id} must not use openai-responses targetFormat`, () => {
    const model = githubModel(id);
    assert.ok(model, `${id} must be registered under github`);
    assert.notEqual(
      model.targetFormat,
      "openai-responses",
      `github/${id} must use Messages or Chat Completions`
    );
  });
}

test("#2911 github/claude-sonnet-5 stays on the native Messages format", () => {
  const model = githubModel("claude-sonnet-5");
  assert.ok(model, "claude-sonnet-5 must be registered");
  assert.equal(model.targetFormat, "claude");
});

// Regression guard: models with `/responses` in the curated Copilot catalog keep the Responses API.
for (const id of [
  "gpt-6-astra",
  "gpt-6-luna",
  "gpt-5.6-sol",
  "gpt-5.6-terra",
  "gpt-5.6-luna",
  "mai-code-2-flash",
  "grok-4.6",
]) {
  test(`#2911 github/${id} still uses openai-responses`, () => {
    const model = githubModel(id);
    assert.ok(model, `${id} must be registered`);
    assert.equal(
      model.targetFormat,
      "openai-responses",
      `github/${id} must keep the Responses API`
    );
  });
}

// Sanity: lookup-by-id helper resolves the same entries.
test("#2911 getModelsByProviderId(github) reflects the targetFormat changes", () => {
  const models = getModelsByProviderId("github");
  const opus5 = models.find((m) => m.id === "claude-opus-5");
  assert.ok(opus5, "claude-opus-5 resolvable via getModelsByProviderId");
  assert.equal(opus5.targetFormat, "claude");
});

test("Copilot keeps independent effort lists and model-specific sampling restrictions", () => {
  const efforts = new Set<readonly string[]>();
  const restrictions = new Set<readonly string[]>();
  for (const id of [
    "gpt-5.6-sol",
    "gpt-5.6-terra",
    "gpt-5.6-luna",
    "claude-fable-5.1",
    "claude-sonnet-5",
    "claude-opus-5",
    "claude-opus-4.8-fast",
    "claude-opus-4.8",
  ]) {
    const model = githubModel(id);
    assert.ok(model);
    const gpt = id.startsWith("gpt-");
    const levels = ["low", "medium", "high", "xhigh", "max"];
    assert.deepEqual(model.supportedThinkingEfforts, gpt ? ["none", ...levels] : levels, id);
    assert.equal(model.maxInputTokens, gpt ? 922000 : 936000, id);
    assert.equal(model.maxOutputTokens, gpt ? 128000 : 64000, id);
    efforts.add(model.supportedThinkingEfforts);
    if (id.startsWith("claude-opus-")) {
      assert.deepEqual(model.unsupportedParams, ["temperature", "top_p", "top_k"]);
      restrictions.add(model.unsupportedParams);
    } else {
      assert.equal(model.unsupportedParams, undefined, id);
    }
  }
  assert.equal(efforts.size, 8);
  assert.equal(restrictions.size, 3);
});
