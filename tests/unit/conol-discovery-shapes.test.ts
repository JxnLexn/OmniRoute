import assert from "node:assert/strict";
import test from "node:test";

import {
  clampConolEffort,
  parseConolAgentServers,
  resolveConolModelSelection,
} from "../../open-sse/services/conolModels.ts";

test("Conol selects the named agent and normalizes mixed model and preset lists", () => {
  const agent = {
    name: "chosen",
    defaultModel: "m",
    models: [
      null,
      [],
      {
        modelId: "m",
        displayName: "Model",
        inputModalities: [3, "IMAGE"],
        efforts: ["HIGH", false, " low ", "high", "unknown"],
      },
      "m",
    ],
    modelPresets: [false, { id: "p", text: "m" }, { id: "p", text: "duplicate" }],
  };
  const server = {
    id: "s",
    capabilities: { defaultAgent: "chosen", agents: [null, { name: "other" }, agent] },
  };
  assert.deepEqual(parseConolAgentServers({ agentServers: [[], null, server] }), {
    agentServerId: "s",
    defaultModel: "m",
    models: [{ id: "m", name: "Model", supportsVision: true, efforts: ["low", "high"] }],
    modelPresets: [{ id: "p", text: "m" }],
  });
});

test("an invalid first agent leaves the server fallback intact when no name matches", () => {
  const server = {
    models: [{ id: "fallback", name: "Fallback" }],
    capabilities: {
      defaultAgent: "missing",
      agents: [null, { name: "other", models: ["unexpected"] }],
    },
  };
  assert.deepEqual(parseConolAgentServers({ servers: [server] }).models, [
    { id: "fallback", name: "Fallback" },
  ]);
});

test("only the final recognized effort suffix is removed", () => {
  assert.deepEqual(resolveConolModelSelection("cnl/sample-low-xhigh"), {
    model: "sample-low",
    effort: "xhigh",
    effortExplicit: true,
  });
  assert.equal(resolveConolModelSelection("sample-high-extra").effortExplicit, false);
});

test("model labels use the final path segment and preserve empty name parts", () => {
  const { models } = parseConolAgentServers([{ models: ["vendor/gpt--mini"] }]);
  assert.deepEqual(models, [{ id: "vendor/gpt--mini", name: "GPT  Mini" }]);
});

test("effort selection falls back to the weakest supported level above a request", () => {
  assert.equal(clampConolEffort("low", ["high", "medium"]), "medium");
  assert.equal(clampConolEffort("low", []), null);
});
