import assert from "node:assert/strict";
import test from "node:test";
import "../_setup/isolateDataDir.ts";

test("both proxy schedulers read the background flag on each start", async (t) => {
  const saved = { ...process.env };
  const core = await import("../../src/lib/db/core.ts");
  t.after(() => {
    core.resetDbInstance();
    for (const key of [
      "PROXY_HEALTH_ENABLED",
      "FREE_PROXY_AUTO_SYNC_ENABLED",
      "FREE_PROXY_1PROXY_ENABLED",
      "NEXT_PHASE",
      "OMNIROUTE_DISABLE_BACKGROUND_SERVICES",
    ]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
  process.env.PROXY_HEALTH_ENABLED = "false";
  process.env.FREE_PROXY_AUTO_SYNC_ENABLED = "false";
  const health = await import("../../src/lib/proxyHealth/scheduler.ts");
  const sync = await import("../../src/lib/freeProxyProviders/scheduler.ts");
  core.getDbInstance();
  process.env.PROXY_HEALTH_ENABLED = "true";
  process.env.FREE_PROXY_AUTO_SYNC_ENABLED = "true";
  process.env.FREE_PROXY_1PROXY_ENABLED = "true";
  delete process.env.NEXT_PHASE;

  const timer = t.mock.method(globalThis, "setTimeout", () => ({ unref() {} }));
  for (const [value, disabled] of [
    [" YeS ", true],
    ["off", false],
    ["ON", true],
    ["0", false],
  ] as const) {
    process.env.OMNIROUTE_DISABLE_BACKGROUND_SERVICES = value;
    timer.mock.resetCalls();
    health.initProxyHealthCheck();
    assert.equal(timer.mock.callCount(), disabled ? 0 : 1, value);
    try {
      sync.initFreeProxyAutoSync();
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(Boolean(globalThis.__freeProxyAutoSyncStartupTimer), !disabled, value);
    } finally {
      sync.stopFreeProxyAutoSync();
    }
  }
});
