import assert from "node:assert/strict";
import test from "node:test";

import { getRegisteredAgentById, setCustomAgents } from "../../src/lib/acp/registry.ts";

test("registered agent lookup reflects replacement and removal of custom settings", (t) => {
  t.after(() => setCustomAgents([]));
  const agent = {
    id: "custom-lookup",
    name: "Custom lookup",
    binary: "lookup-cli",
    versionCommand: "lookup-cli --version",
    providerAlias: "lookup",
    spawnArgs: [],
    protocol: "stdio" as const,
  };

  setCustomAgents([agent]);
  assert.deepEqual(getRegisteredAgentById(" CUSTOM-LOOKUP "), {
    ...agent,
    backendMode: "stdio-adapter",
  });

  setCustomAgents([{ ...agent, name: "Updated lookup" }]);
  assert.equal(getRegisteredAgentById(agent.id)?.name, "Updated lookup");

  setCustomAgents([]);
  assert.equal(getRegisteredAgentById(agent.id), undefined);
});
