import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("combo metrics reset respects the selected combo and supports clearing all", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "combo-metrics-"));
  const previous = process.env;
  process.env = { ...previous, DATA_DIR: dataDir, OMNIROUTE_DISABLE_AUTH: "1" };
  delete process.env.INITIAL_PASSWORD;
  delete process.env.REQUIRE_API_KEY;
  t.after(async () => {
    const { resetDbInstance } = await import("../../src/lib/db/core.ts");
    resetDbInstance();
    process.env = previous;
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
  });
  const { GET, DELETE } = await import("../../src/app/api/combos/metrics/route.ts");
  const { recordComboRequest, resetAllComboMetrics } =
    await import("../../open-sse/services/comboMetrics.ts");
  t.after(() => resetAllComboMetrics());
  for (const name of ["first combo", "second"])
    recordComboRequest(name, "test/model", { success: true, latencyMs: 12 });
  const url = "http://localhost/api/combos/metrics";
  const selected = url + "?combo=first%20combo";
  const before = await GET(new Request(selected));
  assert.equal(before.status, 200);
  assert.partialDeepStrictEqual(await before.json(), {
    metrics: { totalRequests: 1, avgLatencyMs: 12 },
  });
  const reset = await DELETE(new Request(selected, { method: "DELETE" }));
  assert.equal(reset.status, 200);
  assert.deepEqual(await reset.json(), { success: true, message: "Metrics reset for first combo" });
  const missing = await GET(new Request(selected));
  assert.deepEqual(await missing.json(), {
    metrics: null,
    message: "No metrics for this combo yet",
  });
  const remaining = await GET(new Request(url));
  assert.partialDeepStrictEqual(await remaining.json(), {
    metrics: { second: { totalRequests: 1 } },
  });
  const clear = await DELETE(new Request(url, { method: "DELETE" }));
  assert.equal(clear.status, 200);
  assert.deepEqual(await (await GET(new Request(url))).json(), { metrics: {} });
});
