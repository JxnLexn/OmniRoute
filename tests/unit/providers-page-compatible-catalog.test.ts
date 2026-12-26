import assert from "node:assert/strict";
import test from "node:test";

import {
  isManagedProviderConnectionId,
  resolveProviderCatalogEntry,
} from "@/lib/providers/catalog";

const compatibleLabels = {
  ccCompatibleName: "Claude Code endpoint",
  anthropicCompatibleName: "Anthropic endpoint",
  openAiCompatibleName: "OpenAI endpoint",
};

test("unnamed compatible nodes use localized labels with Claude Code taking precedence over Anthropic", () => {
  for (const [id, type, name, textIcon] of [
    [
      "anthropic-compatible-cc-demo",
      "anthropic-compatible",
      compatibleLabels.ccCompatibleName,
      "CC",
    ],
    [
      "anthropic-compatible-demo",
      "anthropic-compatible",
      compatibleLabels.anthropicCompatibleName,
      "AC",
    ],
    ["openai-compatible-demo", "openai-compatible", compatibleLabels.openAiCompatibleName, "OC"],
  ]) {
    const entry = resolveProviderCatalogEntry(id, {
      providerNode: { id, type, name: "", iconUrl: null, apiType: "", baseUrl: "" },
      compatibleLabels,
    });
    assert.ok(entry?.isCompatible);
    assert.equal(entry.name, name);
    assert.equal(entry.textIcon, textIcon);
    assert.equal(entry.iconUrl, undefined);
    assert.equal(entry.apiType, undefined);
    assert.equal(entry.baseUrl, undefined);
  }
});

test("configured compatible node metadata overrides default labels", () => {
  const providerNode = {
    id: "openai-compatible-demo",
    name: "Team models",
    apiType: "responses",
    baseUrl: "https://example.test/v1",
    iconUrl: "https://example.test/icon.svg",
  };
  const entry = resolveProviderCatalogEntry(providerNode.id, { providerNode, compatibleLabels });
  assert.ok(entry?.isCompatible);
  assert.equal(entry.name, providerNode.name);
  assert.equal(entry.apiType, providerNode.apiType);
  assert.equal(entry.baseUrl, providerNode.baseUrl);
  assert.equal(entry.iconUrl, providerNode.iconUrl);
});

test("incomplete compatible options fall back to the static catalog", () => {
  const providerNode = { id: "unlisted-demo-node" };
  assert.equal(resolveProviderCatalogEntry(providerNode.id, { providerNode }), null);
  const builtin = resolveProviderCatalogEntry("openai");
  assert.ok(builtin && !builtin.isCompatible);
  assert.deepEqual(resolveProviderCatalogEntry("openai", { compatibleLabels }), builtin);
  assert.deepEqual(
    resolveProviderCatalogEntry("openai", { providerNode, compatibleLabels: null }),
    builtin
  );
});

test("the catalog manages dual-auth providers and rejects unknown connection IDs", () => {
  assert.equal(isManagedProviderConnectionId("clinepass"), true);
  assert.equal(isManagedProviderConnectionId("unlisted-demo-node"), false);
});
