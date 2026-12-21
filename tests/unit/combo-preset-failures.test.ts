import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const previous = process.env.DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), "combo-preset-failures-"));
process.env.DATA_DIR = dir;

const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { getComboByName } = await import("../../src/lib/db/combos.ts");
const { POST } = await import("../../src/app/api/combos/presets/route.ts");

test.after(() => {
  resetDbInstance();
  if (previous === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previous;
  rmSync(dir, { recursive: true, force: true });
});

test("an unreadable preset body returns a validation error without creating a combo", async (t) => {
  const request = new Request("http://localhost/api/combos/presets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ preset: "cursor" }),
  });
  t.mock.method(request, "json", () => Promise.reject({ reason: "unreadable" }));

  const response = await POST(request);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /Expected a Cursor or Claude preset/);
  assert.equal(await getComboByName("composer-2.5"), null);
});
