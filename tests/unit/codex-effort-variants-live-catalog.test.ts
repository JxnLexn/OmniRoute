import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const originalDir = process.env.DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), "live-catalog-"));
process.env.DATA_DIR = dir;
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { isModelInLiveCatalog, loadAuthoritativeLiveCatalogs } =
  await import("../../src/app/api/models/liveCatalogAvailability.ts");

test.after(() => {
  resetDbInstance();
  if (originalDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDir;
  rmSync(dir, { recursive: true, force: true });
});

test("static and unsynced providers leave the static model list available", async () => {
  const catalogs = await loadAuthoritativeLiveCatalogs(["command-code", "opencode-zen"]);
  assert.deepEqual(catalogs, new Map());
});

test("a listed effort variant does not imply availability of its base or sibling tiers", () => {
  const liveIds = new Set(["gpt-6.1-sol-ultra"]);
  assert.equal(isModelInLiveCatalog("codex", "gpt-6.1-sol-ultra", liveIds), true);
  assert.equal(isModelInLiveCatalog("codex", "gpt-6.1-sol", liveIds), false);
  assert.equal(isModelInLiveCatalog("codex", "gpt-6.1-sol-max", liveIds), false);
});

test("an unregistered model with an effort suffix needs an exact live entry", () => {
  const id = "unlisted-demo-ultra";
  const liveIds = new Set(["unlisted-demo"]);
  assert.equal(isModelInLiveCatalog("codex", id, liveIds), false);
  liveIds.add(id);
  assert.equal(isModelInLiveCatalog("codex", id, liveIds), true);
});
