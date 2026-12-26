import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { makeManagementSessionRequest } from "../helpers/managementSession.ts";

const originalDir = process.env.DATA_DIR;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "combo-forecast-query-"));
process.env.DATA_DIR = dir;

const core = await import("../../src/lib/db/core.ts");
const forecast = await import("../../src/app/api/usage/combo-forecast/route.ts");
const autopilot = await import("../../src/app/api/usage/combo-health-autopilot/route.ts");

test.after(() => {
  core.resetDbInstance();
  fs.rmSync(dir, { recursive: true, force: true });
  if (originalDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDir;
});

for (const [endpoint, route, range] of [
  ["combo-forecast", forecast, "7d"],
  ["combo-health-autopilot", autopilot, "24h"],
] as const) {
  test(endpoint + " defaults empty filters and reads the first value", async () => {
    const get = async (query: string) =>
      route.GET(
        await makeManagementSessionRequest("http://localhost/api/usage/" + endpoint + "?" + query)
      );
    const response = await get("range=&range=1h&horizon=&comboId=");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.timeRange, range);
    assert.equal(body.horizon, "30d");
    assert.equal((await get("horizon=1h")).status, 400);
    assert.equal((await get("comboId=11111111-1111-7111-8111-111111111111")).status, 400);
  });
}
