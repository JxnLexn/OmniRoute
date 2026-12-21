import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCompactProviderEntriesForPage,
  getCompactProviderAuthType,
  type CompactProviderEntryOptions,
} from "../../src/app/(dashboard)/dashboard/providers/providerCompactMode.ts";
import type { ProviderEntry } from "../../src/app/(dashboard)/dashboard/providers/providerPageUtils.ts";

function entry(providerId: string): ProviderEntry {
  return {
    providerId,
    provider: { id: providerId },
    stats: { total: 1 },
    displayAuthType: "apikey",
    toggleAuthType: "apikey",
  };
}

function options(activeCategory: string): CompactProviderEntryOptions<ProviderEntry["provider"]> {
  return {
    activeCategory,
    showFreeOnly: false,
    freeSectionEntries: [
      { ...entry("free-tier"), displayAuthType: "oauth", toggleAuthType: "free" },
    ],
    compatibleProviderEntries: [{ ...entry("custom"), displayAuthType: "compatible" }],
    oauthProviderEntries: ["cursor", "claude"].map((id) => ({
      ...entry(id),
      displayAuthType: "oauth",
      toggleAuthType: "oauth",
    })),
    ideProviderEntries: [entry("cursor")],
    noAuthEntries: [{ ...entry("public"), displayAuthType: "no-auth", toggleAuthType: "no-auth" }],
    upstreamProxyEntries: [entry("proxy")],
    llmProviderEntries: [entry("shared")],
    aggregatorProviderEntries: [entry("gateway")],
    enterpriseProviderEntries: [entry("enterprise")],
    embeddingRerankProviderEntries: [entry("embedding")],
    imageProviderEntries: [entry("shared"), entry("image")],
    videoProviderEntries: [entry("video")],
    webCookieProviderEntries: [entry("web")],
    searchProviderEntries: [entry("search")],
    webFetchEntries: [entry("fetch")],
    audioProviderEntries: [entry("audio")],
    localProviderEntries: [entry("local")],
    cloudAgentProviderEntries: [entry("agent")],
  };
}

describe("compact provider groups", () => {
  it("keeps IDE entries out of OAuth and uses the IDE card in the combined list", () => {
    const groups = options("all");
    const combined = buildCompactProviderEntriesForPage(groups);
    assert.deepEqual(
      combined.filter((row) => row.providerId === "cursor"),
      groups.ideProviderEntries
    );
    assert.deepEqual(
      buildCompactProviderEntriesForPage(options("oauth")).map((row) => row.providerId),
      ["claude"]
    );
    assert.deepEqual(buildCompactProviderEntriesForPage(options("ide")), groups.ideProviderEntries);
  });

  it("combines API key groups in display order with shared models listed once", () => {
    assert.deepEqual(
      buildCompactProviderEntriesForPage(options("apikey")).map((row) => row.providerId),
      ["shared", "gateway", "enterprise", "embedding", "image", "video"]
    );
  });

  it("gives free-only mode precedence over the selected category and display type", () => {
    const groups = options("compatible");
    const rows = buildCompactProviderEntriesForPage({ ...groups, showFreeOnly: true });
    assert.deepEqual(rows, groups.freeSectionEntries);
    assert.equal(getCompactProviderAuthType(rows[0], true), "free");
    assert.equal(getCompactProviderAuthType(rows[0], false), "oauth");
    assert.equal(
      getCompactProviderAuthType(groups.compatibleProviderEntries[0], false),
      "compatible"
    );
    assert.equal(getCompactProviderAuthType(entry("openai"), false), "apikey");
  });

  it("isolates each specialized category, including web fetch versus search", () => {
    for (const [category, expected] of Object.entries({
      compatible: "custom",
      "no-auth": "public",
      "upstream-proxy": "proxy",
      webcookie: "web",
      search: "search",
      webfetch: "fetch",
      audio: "audio",
      local: "local",
      cloudagent: "agent",
    })) {
      const rows = buildCompactProviderEntriesForPage(options(category));
      assert.deepEqual(
        rows.map((row) => row.providerId),
        [expected],
        category
      );
    }
  });
});
