import assert from "node:assert/strict";
import test from "node:test";
import { refreshCodebuddyCnToken } from "../../open-sse/services/tokenRefresh/providers/codebuddyCn.ts";
import { refreshCodebuddyIntlToken } from "../../open-sse/services/tokenRefresh/providers/codebuddyIntl.ts";
import { CODEBUDDY_CN_CONFIG, CODEBUDDY_INTL_CONFIG } from "../../src/lib/oauth/constants/oauth.ts";

test("CodeBuddy refresh keeps regional configuration and error labels paired across calls", async (t) => {
  const calls: unknown[] = [];
  const labels: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push([url, headers.get("x-domain"), headers.get("user-agent")]);
    return new Response("unavailable", { status: 503 });
  });
  const log = { error: (_tag: string, message: string) => labels.push(message) };
  for (const refresh of [
    refreshCodebuddyCnToken,
    refreshCodebuddyIntlToken,
    refreshCodebuddyCnToken,
  ]) {
    assert.equal(await refresh("synthetic", log), null);
  }
  assert.deepEqual(
    calls,
    [CODEBUDDY_CN_CONFIG, CODEBUDDY_INTL_CONFIG, CODEBUDDY_CN_CONFIG].map((config) => [
      config.refreshUrl,
      config.domain,
      config.userAgent,
    ])
  );
  assert.deepEqual(
    labels,
    ["CN", "Intl", "CN"].map((region) => `Failed to refresh CodeBuddy ${region} token`)
  );
});
