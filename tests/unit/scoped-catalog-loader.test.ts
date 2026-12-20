import assert from "node:assert/strict";
import test from "node:test";

import {
  EMERGENCY_FALLBACK_CONFIG,
  setEmergencyFallbackFeatureFlagResolverForTest,
} from "../../open-sse/services/emergencyFallback.ts";
import { ghComboGate } from "../../src/sse/handlers/chat/githubLiveCatalogFilter.ts";
import { resolveEmergencyFallbackDecision } from "../../src/sse/handlers/emergencyFallbackHeader.ts";

test("catalog reads coalesce within one request, provider and consumer", async (t) => {
  setEmergencyFallbackFeatureFlagResolverForTest(() => true);
  t.after(() => setEmergencyFallbackFeatureFlagResolverForTest(null));
  const scope = {};
  const reads: string[] = [];
  const empty = async (provider: string) => {
    reads.push(provider);
    return { authoritative: true, models: [] };
  };
  const gate = () => ghComboGate(scope, "github", "model", empty);
  assert.deepEqual(await Promise.all([gate(), gate()]), [false, false]);
  assert.deepEqual(reads, ["github"]);

  const fallback = () =>
    resolveEmergencyFallbackDecision(
      402,
      "",
      false,
      scope,
      async (provider) => {
        reads.push(provider);
        return {
          authoritative: true,
          models: [{ id: "model", name: "Model", source: "imported" }],
        };
      },
      { ...EMERGENCY_FALLBACK_CONFIG, provider: "github", model: "model" }
    );
  const results = await Promise.all([fallback(), fallback()]);
  assert.deepEqual(
    results.map((result) => result.shouldFallback),
    [true, true]
  );
  assert.deepEqual(reads, ["github", "github"]);

  await ghComboGate(scope, "gh", "model", empty);
  await ghComboGate({}, "github", "model", empty);
  assert.deepEqual(reads, ["github", "github", "gh", "github"]);
});

test("a rejected catalog promise is retained for the same scope", async () => {
  const scope = {};
  let reads = 0;
  const load = async () => {
    reads++;
    throw new Error("offline");
  };
  await assert.rejects(ghComboGate(scope, "github", "one", load), /offline/);
  await assert.rejects(ghComboGate(scope, "github", "two", load), /offline/);
  assert.equal(reads, 1);
});
