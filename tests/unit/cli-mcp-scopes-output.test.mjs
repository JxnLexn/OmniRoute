import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Command } from "commander";
import { registerMcp } from "../../bin/cli/commands/mcp.mjs";

test("mcp scopes prints the scope list and forwards the selected tool", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mcp-scopes-"));
  const env = process.env;
  process.env = { ...env, DATA_DIR: dir, OMNIROUTE_BASE_URL: "https://fixture.invalid" };
  t.after(() => {
    process.env = env;
    rmSync(dir, { recursive: true, force: true });
  });
  const scopes = ["read:catalog", "read:usage"];
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ scopes, description: "extra" })
  );
  const output = t.mock.method(process.stdout, "write", () => true);
  const program = new Command().option("--output <format>", "", "json");
  registerMcp(program);
  await program.parseAsync(["mcp", "scopes", "--tool", "sample"], { from: "user" });
  assert.equal(fetch.mock.callCount(), 1);
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.pathname, "/api/mcp/tools");
  assert.equal(url.searchParams.get("tool"), "sample");
  assert.equal(url.searchParams.get("meta"), "scopes");
  assert.deepEqual(JSON.parse(output.mock.calls[0].arguments[0]), scopes);
});
