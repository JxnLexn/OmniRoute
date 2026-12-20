import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeManagementSessionRequest } from "../helpers/managementSession.ts";

const dataDir = mkdtempSync(join(tmpdir(), "model-alias-validation-"));
process.env.DATA_DIR = dataDir;
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { GET, PUT, DELETE } = await import("../../src/app/api/models/alias/route.ts");
test.after(() => {
  resetDbInstance();
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
});
const url = "http://localhost/api/models/alias";

test("invalid alias writes retain request diagnostics", async () => {
  for (const body of ["{", { model: "openai/gpt-4o-mini", alias: "  " }]) {
    const response = await PUT(
      await makeManagementSessionRequest(url, {
        method: "PUT",
        body,
        headers: { "x-request-id": "alias-invalid" },
      })
    );
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("X-Request-Id"), "alias-invalid");
    assert.partialDeepStrictEqual(await response.json(), { error: { message: "Invalid request" } });
  }
  const missing = await DELETE(await makeManagementSessionRequest(url, { method: "DELETE" }));
  assert.equal(missing.status, 400);
  assert.deepEqual(await missing.json(), { error: "Alias required" });
});

test("trimmed alias and model survive lookup until deletion", async () => {
  const alias = "test-fast-model";
  const model = "openai/gpt-4o-mini";
  const saved = await PUT(
    await makeManagementSessionRequest(url, {
      method: "PUT",
      body: { alias: " " + alias + " ", model: " " + model + " " },
    })
  );
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { success: true, alias, model });
  const target = url + "?alias=" + alias;
  const lookup = await GET(await makeManagementSessionRequest(target));
  assert.equal(lookup.status, 200);
  assert.equal(lookup.headers.get("X-Model-Alias-Resolved"), model);
  const removed = await DELETE(await makeManagementSessionRequest(target, { method: "DELETE" }));
  assert.equal(removed.status, 200);
  assert.deepEqual(await removed.json(), { success: true });
  const { getModelAliases } = await import("../../src/lib/db/models.ts");
  assert.equal(Object.hasOwn(await getModelAliases(), alias), false);
});
