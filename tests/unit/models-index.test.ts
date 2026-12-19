import assert from "node:assert/strict";
import test from "node:test";

test("the model entry point exposes the database operations used by routes", async () => {
  const models = await import("../../src/models/index.ts");
  const providers = await import("../../src/lib/db/providers.ts");
  const keys = await import("../../src/lib/db/apiKeys.ts");

  assert.equal(models.createProviderConnection, providers.createProviderConnection);
  assert.equal(models.deleteProviderConnections, providers.deleteProviderConnections);
  assert.equal(models.getProviderNodes, providers.getProviderNodes);
  assert.equal(models.validateApiKey, keys.validateApiKey);
});
