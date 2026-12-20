import assert from "node:assert/strict";
import test from "node:test";

import {
  isTopLevelCacheWriteOnly,
  pickCacheCreationTokens,
  resolveCacheCreationInPrompt,
} from "../../open-sse/utils/pickCacheCreationTokens.ts";

test("absent usage and zero writes do not signal a standalone cache write", () => {
  assert.equal(isTopLevelCacheWriteOnly(null), false);
  assert.equal(pickCacheCreationTokens(null), undefined);
  assert.equal(resolveCacheCreationInPrompt(null), undefined);
  assert.equal(isTopLevelCacheWriteOnly({ cache_write_tokens: 0 }), false);
  assert.equal(pickCacheCreationTokens({ cache_write_tokens: 0 }), 0);
});

test("a standalone write becomes inclusive only when a nested alias supplies the count", () => {
  const standalone = { cache_write_tokens: 42 };
  assert.equal(isTopLevelCacheWriteOnly(standalone), true);
  assert.equal(resolveCacheCreationInPrompt(standalone), undefined);

  const nested = { ...standalone, prompt_tokens_details: { cache_write_tokens: 7 } };
  assert.equal(isTopLevelCacheWriteOnly(nested), false);
  assert.equal(pickCacheCreationTokens(nested), 7);
  assert.equal(resolveCacheCreationInPrompt(nested), true);
});

test("explicit zero counts override a nonzero top-level write alias", () => {
  for (const fields of [
    { cache_creation_input_tokens: 0 },
    { input_tokens_details: { cache_creation_tokens: 0 } },
    { prompt_tokens_details: { cache_write_tokens: 0 } },
  ]) {
    const usage = { cache_write_tokens: 42, ...fields };
    assert.equal(isTopLevelCacheWriteOnly(usage), false);
    assert.equal(pickCacheCreationTokens(usage), 0);
    assert.equal(resolveCacheCreationInPrompt(usage), undefined);
  }
});
