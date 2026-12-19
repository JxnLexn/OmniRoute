import assert from "node:assert/strict";
import test from "node:test";

import { TlsClient } from "../../open-sse/utils/tlsClient.ts";

test("circuit cache evicts the least recently updated key only above capacity", () => {
  const client = new TlsClient(null, 1);
  const circuits = client["circuits"];
  client["recordFailure"]("first");
  client["recordFailure"]("second");
  assert.deepEqual([...circuits.keys()], ["first", "second"]);

  client["recordFailure"]("first");
  client["recordFailure"]("third");
  assert.deepEqual([...circuits.keys()], ["first", "third"]);
  assert.equal(circuits.get("first")?.failureCount, 2);
});
