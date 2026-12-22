import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { z } from "zod";
const TEST_DATA_DIR = mkdtempSync(join(tmpdir(), "preview-bd-"));
process.env.DATA_DIR = TEST_DATA_DIR;
process.env.API_KEY_SECRET = process.env.API_KEY_SECRET ?? "test-secret-32-chars-min-aaaaaaaa";
delete process.env.INITIAL_PASSWORD;
const core = await import("../../../src/lib/db/core.ts");
const route = await import("../../../src/app/api/compression/preview/route.ts");
function makeReq(body: unknown) {
  return new Request("http://localhost/api/compression/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
test.beforeEach(() => core.resetDbInstance());
test.after(() => {
  core.resetDbInstance();
  rmSync(TEST_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
test("response carries a non-empty engineBreakdown for a single engine", async () => {
  const res = await route.POST(
    makeReq({
      messages: [{ role: "user", content: "$ git status\nOn branch main\nnothing to commit" }],
      engineId: "rtk",
    })
  );
  assert.equal(res.status, 200);
  const step = z.object({ engine: z.string(), compressedTokens: z.number().int().nonnegative() });
  const body = z.object({ engineBreakdown: z.array(step).min(1) }).parse(await res.json());
  assert.equal(body.engineBreakdown[0].engine, "rtk");
});
