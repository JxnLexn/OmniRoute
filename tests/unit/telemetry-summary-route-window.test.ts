import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dataDir = mkdtempSync(join(tmpdir(), "telemetry-summary-"));
process.env.DATA_DIR = dataDir;
const { GET } = await import("../../src/app/api/telemetry/summary/route.ts");
const { RequestTelemetry, recordTelemetry } =
  await import("../../src/shared/utils/requestTelemetry.ts");
const { resetDbInstance } = await import("../../src/lib/db/core.ts");

test.after(() => {
  resetDbInstance();
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
});

test("telemetry includes the exact window boundary and defaults to five minutes", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  recordTelemetry(new RequestTelemetry("window-boundary"));
  const url = "http://localhost/api/telemetry/summary";
  async function check(query: string, count: number) {
    const response = await GET(new Request(url + query));
    assert.equal(response.status, 200);
    assert.partialDeepStrictEqual(await response.json(), { count, totalRequests: count });
  }
  now += 300000;
  await check("", 1);
  await check("?windowMs=299999", 0);
  now += 1;
  await check("", 0);
  await check("?windowMs=300001", 1);
});
