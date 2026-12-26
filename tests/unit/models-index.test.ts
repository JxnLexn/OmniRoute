import assert from "node:assert/strict";
import test from "node:test";

import * as models from "../../src/models/index.ts";
import * as providers from "../../src/lib/db/providers.ts";
import * as keys from "../../src/lib/db/apiKeys.ts";

test("the model entry point keeps the provider and key operations used by routes", () => {
  assert.equal(models.createProviderConnection, providers.createProviderConnection);
  assert.equal(models.deleteProviderConnections, providers.deleteProviderConnections);
  assert.equal(models.getProviderNodes, providers.getProviderNodes);
  assert.equal(models.validateApiKey, keys.validateApiKey);
});

test("database management operations stay available directly from their owning modules", () => {
  for (const [name, operation] of Object.entries({
    deleteProviderConnection: providers.deleteProviderConnection,
    getProviderNodesCount: providers.getProviderNodesCount,
    getApiKeys: keys.getApiKeys,
    createApiKey: keys.createApiKey,
    deleteApiKey: keys.deleteApiKey,
  })) {
    assert.equal(typeof operation, "function", name);
    assert.equal(Object.hasOwn(models, name), false, name);
  }
});
