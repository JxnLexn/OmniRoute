import test from "node:test";
import assert from "node:assert/strict";
import { resetDbInstance } from "../../src/lib/db/core.ts";
import { buildShowPayload } from "../../src/lib/vscode/showModel.ts";
import { toOllamaTagModel } from "../../src/lib/vscode/tagModels.ts";

test.after(() => resetDbInstance());
test("raw and grouped tags retain their distinct published identifiers", () => {
  const model = { id: "custom/gpt-example", owned_by: "custom", context_length: 8192 };
  const raw = toOllamaTagModel(model, "raw");
  const grouped = toOllamaTagModel(model, "grouped");
  assert.equal(raw.name, "custom/gpt-example");
  assert.equal(raw.model, raw.name);
  assert.equal(raw.digest, "omniroute:custom/gpt-example");
  assert.equal(grouped.name, "gpt-example__provider_custom");
  assert.equal(grouped.model, grouped.name);
  assert.equal(grouped.digest, `omniroute:${grouped.name}`);
  assert.deepEqual(grouped.details, raw.details);
  assert.equal(raw.details.family, "gpt-example");
  assert.equal(raw.details.parameter_size, "8192 ctx");
  assert.equal(raw.modified_at, "2026-01-01T00:00:00Z");
  assert.equal(raw.size, 0);
});

test("missing tag ids and context keep the existing fallback values", () => {
  const tag = toOllamaTagModel({}, "raw");
  assert.equal(tag.model, "unknown");
  assert.equal(tag.details.family, "omniroute");
  assert.equal(tag.details.parameter_size, "unknown");
  assert.equal("supports_reasoning_effort" in tag, false);
  assert.equal("configurationSchema" in tag.details, false);
});

test("show and tags expose the same effort aliases and schema for a selected variant", () => {
  const model = {
    id: "custom/example-high",
    supports_reasoning_effort: ["low", "high"],
    defaultReasoningEffort: "low",
  };
  const show = buildShowPayload(model, "Example", model.id);
  const raw = toOllamaTagModel(model, "raw");
  const grouped = toOllamaTagModel(model, "grouped");
  for (const fields of [
    show,
    show.details,
    show.model_info,
    raw,
    raw.details,
    grouped,
    grouped.details,
  ]) {
    assert.deepEqual(fields.supports_reasoning_effort, ["low", "high"]);
    assert.equal(fields.supportsReasoningEffort, fields.supports_reasoning_effort);
    assert.equal(fields.selected_reasoning_effort, "high");
    assert.equal(fields.selectedReasoningEffort, "high");
    assert.equal(fields.defaultReasoningEffort, "high");
    assert.equal(fields.configSchema?.properties.reasoningEffort.default, "high");
    assert.equal(fields.configurationSchema, fields.configSchema);
  }
});

test("show and tags omit reasoning fields when the model has no reasoning support", () => {
  const model = { id: "custom/plain" };
  const show = buildShowPayload(model, "Plain", model.id);
  const tag = toOllamaTagModel(model, "raw");
  for (const fields of [show, show.details, show.model_info, tag, tag.details]) {
    assert.equal("supportsReasoningEffort" in fields, false);
    assert.equal("selected_reasoning_effort" in fields, false);
    assert.equal("configSchema" in fields, false);
  }
});
