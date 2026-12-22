import assert from "node:assert/strict";
import test from "node:test";

import { createTempDataDir } from "../_setup/tempDataDir.ts";

const { cleanup } = createTempDataDir("provider-prefix-index-");
test.after(cleanup);
const { getDbInstance } = await import("../../src/lib/db/core.ts");
const { getProviderNodeIdByPrefixSync, getProviderNodePrefixSync, resetProviderNodePrefixCache } =
  await import("../../src/lib/db/providers/nodePrefix.ts");

// Shadow the real table on this connection only, including for malformed legacy rows.
test.afterEach(() => {
  getDbInstance().exec("DROP TABLE IF EXISTS temp.provider_nodes");
  resetProviderNodePrefixCache();
});

test("normalized duplicates resolve to the lowest id and reset refreshes both directions", () => {
  const db = getDbInstance();
  db.exec(`
    CREATE TEMP TABLE provider_nodes (id, prefix);
    INSERT INTO provider_nodes VALUES
      ('z', ' Edge '), ('a', 'EDGE'), ('m', 'edge'),
      ('blank', '  '), ('absent', NULL), (17, 'invalid');
  `);
  resetProviderNodePrefixCache();
  assert.equal(getProviderNodeIdByPrefixSync(" eDGe "), "a");
  assert.equal(getProviderNodePrefixSync("z"), "Edge");
  assert.equal(getProviderNodePrefixSync("blank"), null);
  assert.equal(getProviderNodePrefixSync("absent"), null);
  assert.equal(getProviderNodeIdByPrefixSync("invalid"), null);
  assert.equal(getProviderNodeIdByPrefixSync("  "), null);
  assert.equal(getProviderNodePrefixSync(""), null);

  db.exec("UPDATE temp.provider_nodes SET prefix = 'new' WHERE id = 'a'");
  resetProviderNodePrefixCache();
  assert.equal(getProviderNodePrefixSync("a"), "new");
  assert.equal(getProviderNodeIdByPrefixSync("new"), "a");
  assert.equal(getProviderNodeIdByPrefixSync("edge"), "m");
});

test("an unreadable prefix column does not cache a failed lookup", () => {
  const db = getDbInstance();
  db.exec("CREATE TEMP TABLE provider_nodes (id TEXT)");
  resetProviderNodePrefixCache();
  assert.equal(getProviderNodePrefixSync("node"), null);
  assert.equal(getProviderNodeIdByPrefixSync("local"), null);

  db.exec(`
    ALTER TABLE temp.provider_nodes ADD COLUMN prefix TEXT;
    INSERT INTO temp.provider_nodes VALUES ('node', 'local');
  `);
  assert.equal(getProviderNodeIdByPrefixSync("local"), "node");
  assert.equal(getProviderNodePrefixSync("node"), "local");
});
