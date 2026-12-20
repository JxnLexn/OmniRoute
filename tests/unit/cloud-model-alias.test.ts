import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeManagementSessionRequest } from "../helpers/managementSession.ts";

const dataDir = mkdtempSync(join(tmpdir(), "cloud-model-alias-"));
process.env.DATA_DIR = dataDir;
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { getModelAliases } = await import("../../src/lib/db/models.ts");
const { GET, PUT } = await import("../../src/app/api/cloud/models/alias/route.ts");
test.after(() => {
  resetDbInstance();
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
});
const url = "http://localhost/api/cloud/models/alias";

test("cloud alias lookup rejects a missing key", async () => {
  const response = await GET(new Request(url));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Missing API key" });
});

test("repeating a cloud alias assignment succeeds but a different target cannot replace it", async () => {
  const alias = "test-cloud-alias";
  const model = "openai/gpt-4o-mini";
  async function assign(target: string) {
    return PUT(
      await makeManagementSessionRequest(url, { method: "PUT", body: { alias, model: target } })
    );
  }
  for (let i = 0; i < 2; i++) {
    const saved = await assign(model);
    assert.equal(saved.status, 200);
    assert.partialDeepStrictEqual(await saved.json(), { success: true, alias, model });
  }
  const conflict = await assign("openai/gpt-4o");
  assert.equal(conflict.status, 400);
  assert.deepEqual(await conflict.json(), {
    error: `Alias '${alias}' already in use for model '${model}'`,
  });
  assert.equal((await getModelAliases())[alias], model);
});
