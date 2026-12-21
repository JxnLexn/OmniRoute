import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "lkgp-record-shapes-"));
process.env.DATA_DIR = dir;
const { getDbInstance, resetDbInstance } = await import("../../../src/lib/db/core.ts");
const { getLKGP, setLKGP, deleteLKGPByConnectionIds } =
  await import("../../../src/lib/db/settings/lkgp.ts");

test.after(() => {
  resetDbInstance();
  rmSync(dir, { recursive: true, force: true });
});

function storeRaw(model: string, value: string) {
  getDbInstance()
    .prepare("INSERT INTO key_value (namespace, key, value) VALUES ('lkgp', ?, ?)")
    .run(`fixture:${model}`, value);
}

test("reads legacy plain and JSON-encoded provider names", async () => {
  storeRaw("plain", "local");
  storeRaw("quoted", JSON.stringify("remote"));
  assert.deepEqual(await getLKGP("fixture", "plain"), { provider: "local" });
  assert.deepEqual(await getLKGP("fixture", "quoted"), { provider: "remote" });
});

test("only string connection IDs match during cleanup", async () => {
  await setLKGP("fixture", "linked", "remote", "123");
  await setLKGP("fixture", "provider", "local");
  const numeric = { provider: "local", connectionId: 123 };
  storeRaw("numeric", JSON.stringify(numeric));
  assert.deepEqual(await getLKGP("fixture", "linked"), { provider: "remote", connectionId: "123" });
  assert.equal(await deleteLKGPByConnectionIds(["123"]), 1);
  assert.equal(await getLKGP("fixture", "linked"), null);
  assert.deepEqual(await getLKGP("fixture", "provider"), { provider: "local" });
  assert.deepEqual(await getLKGP("fixture", "numeric"), numeric);
});
