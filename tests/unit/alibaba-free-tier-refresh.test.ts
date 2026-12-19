import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const dir = mkdtempSync(join(tmpdir(), "alibaba-refresh-"));
process.env.DATA_DIR = dir;
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { createProviderConnection, getProviderConnectionById } =
  await import("../../src/lib/db/providers.ts");
const { scheduleAlibabaFreeTierProbeRefresh } =
  await import("../../open-sse/services/alibabaFreeTierDiscovery.ts");

test.after(() => {
  resetDbInstance();
  rmSync(dir, { recursive: true, force: true });
});

test("a background model probe persists its classification only on the source connection", async (t) => {
  const providerSpecificData = { alibabaBillingMode: "free", region: "cn" };
  const makeConnection = (name: string) =>
    createProviderConnection({
      provider: "alibaba",
      name,
      authType: "apikey",
      apiKey: name,
      providerSpecificData,
    });
  const source = await makeConnection("source");
  const sibling = await makeConnection("sibling");
  const fetchMock = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  const model = "qwen3-coder-plus";
  const result = scheduleAlibabaFreeTierProbeRefresh(
    "alibaba",
    { id: source.id, apiKey: "synthetic", providerSpecificData },
    [{ id: model }],
    "https://example.invalid/chat/completions"
  );
  assert.equal(result, undefined);

  // The scheduler returns before the database write completes.
  const read = async (id: string) => (await getProviderConnectionById(id))?.providerSpecificData;
  let saved = await read(source.id);
  for (let attempt = 0; !saved?.alibabaFreeTierProbeLastRunAt && attempt < 100; attempt++) {
    await delay(10);
    saved = await read(source.id);
  }
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.deepEqual(saved?.alibabaFreeTierCapableModels, [model]);
  assert.equal(saved?.region, "cn");
  assert.equal((await read(sibling.id))?.alibabaFreeTierProbeLastRunAt, undefined);
});

test("console refresh shares eligibility only with free siblings and preserves local metadata", async () => {
  const { runAlibabaFreeTierClassification } =
    await import("../../open-sse/services/alibabaFreeTierQuotaFetcher.ts");
  const provider = "alibaba-cn";
  const make = (name: string, alibabaBillingMode: string) =>
    createProviderConnection({
      provider,
      name,
      authType: "apikey",
      apiKey: name,
      providerSpecificData: { alibabaBillingMode, local: name },
    });
  const source = await make("console", "free");
  const sibling = await make("free-sibling", "free");
  const paid = await make("paid-sibling", "paid");
  const sync = new Date().toISOString();
  await runAlibabaFreeTierClassification(provider, { id: source.id }, "console", async () => ({
    alibabaBillingMode: "free",
    local: "console",
    alibabaFreeTierQuotaLastSyncAt: sync,
    alibabaFreeTierCapableModels: ["qwen3-coder-plus"],
  }));
  const read = async (id: string) => (await getProviderConnectionById(id))?.providerSpecificData;
  assert.equal((await read(source.id))?.alibabaFreeTierQuotaLastSyncAt, sync);
  const shared = await read(sibling.id);
  assert.equal(shared?.local, "free-sibling");
  assert.deepEqual(shared?.alibabaFreeTierCapableModels, ["qwen3-coder-plus"]);
  assert.equal((await read(paid.id))?.alibabaFreeTierQuotaLastSyncAt, undefined);
});
