import assert from "node:assert/strict";
import test from "node:test";

import * as copilot from "../../open-sse/config/providerHeaderProfiles.ts";
import * as kimi from "../../open-sse/config/providers/registry/kimi/coding/runtime.ts";
import * as zed from "../../open-sse/executors/zedClientVersion.ts";
import { BACKGROUND_REFRESH_RETRY_AFTER_FAILURE_MS } from "../../src/shared/utils/backgroundRefresh.ts";

test("background lookups keep independent retry and successful check deadlines", async (t) => {
  const originalFetch = globalThis.fetch;
  const keys = ["NODE_TEST_CONTEXT", "GITHUB_COPILOT_CLI_VERSION", "KIMI_CLI_VERSION"];
  const saved = keys.map((key) => process.env[key]);
  t.after(() => {
    keys.forEach((key, index) => {
      const value = saved[index];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
    copilot.resetGitHubCopilotCliVersionCache();
    kimi.resetKimiCodeCliVersionCache();
    kimi.setKimiCodeCliVersionFetch(originalFetch);
    zed.resetZedClientVersionCache();
  });
  let now = 100;
  t.mock.method(Date, "now", () => now);
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return Response.json({});
  });

  await copilot.resolveGitHubCopilotCliVersion(async () => Response.json({ version: "0.0.1" }));
  await zed.refreshZedClientVersion(async () => Response.json({ tag_name: "v0.0.1" }));
  for (const key of keys) delete process.env[key];
  kimi.setKimiCodeCliVersionFetch(async () => Response.json({ version: "v0.0.1" }));
  await kimi.refreshKimiCodeCliVersion();
  kimi.setKimiCodeCliVersionFetch(globalThis.fetch);
  function readPins() {
    assert.equal(copilot.getGitHubCopilotCliVersion(), copilot.GITHUB_COPILOT_CLI_VERSION);
    assert.equal(zed.getZedClientVersion(), zed.ZED_CLIENT_VERSION);
    assert.equal(kimi.getKimiCodeCliVersion(), kimi.KIMI_CODE_CLI_VERSION);
  }
  now += BACKGROUND_REFRESH_RETRY_AFTER_FAILURE_MS - 1;
  readPins();
  assert.deepEqual(calls, []);
  now++;
  readPins();
  assert.equal(calls.length, 1);
  assert.match(calls[0], /kimi/);
  now = 100 + copilot.GITHUB_COPILOT_VERSION_CACHE_TTL_MS;
  readPins();
  assert.equal(calls.length, 3);
  assert.match(calls[1], /copilot/);
  assert.match(calls[2], /zed/);
  await Promise.all([
    copilot.resolveGitHubCopilotCliVersion(),
    zed.refreshZedClientVersion(),
    kimi.refreshKimiCodeCliVersion(),
  ]);
});
