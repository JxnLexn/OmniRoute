import assert from "node:assert/strict";
import { test } from "node:test";

import { resolveCacheAwareConfig } from "../../../open-sse/services/compression/cacheAwareConfig.ts";
import { resetPrefixFreeze } from "../../../open-sse/services/compression/prefixFreeze.ts";
import { DEFAULT_COMPRESSION_CONFIG } from "../../../open-sse/services/compression/types.ts";

test("missing and blank system prompts do not count toward prefix preservation", (t) => {
  const settings = {
    COMPRESSION_PREFIX_FREEZE_ENABLED: "true",
    COMPRESSION_PREFIX_FREEZE_THRESHOLD: "2",
  };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }
  resetPrefixFreeze();
  t.after(resetPrefixFreeze);

  const config = {
    ...DEFAULT_COMPRESSION_CONFIG,
    defaultMode: "standard" as const,
    preserveSystemPromptMode: "whenNoCache" as const,
    preserveSystemPrompt: false,
  };
  const user = { role: "user", content: "same text" };
  function preserves(messages: (typeof user)[]) {
    return resolveCacheAwareConfig(config, { messages }, { provider: "test-noncaching-provider" })
      .preserveSystemPrompt;
  }

  const withSystem = [{ role: "system", content: user.content }, user];
  assert.equal(preserves([user]), false);
  assert.equal(preserves([{ role: "system", content: "   " }, user]), false);
  assert.equal(preserves(withSystem), false);
  assert.equal(preserves([user]), false);
  assert.equal(preserves(withSystem), true);
  assert.equal(preserves([user]), false);
  assert.equal(config.preserveSystemPrompt, false);
});
