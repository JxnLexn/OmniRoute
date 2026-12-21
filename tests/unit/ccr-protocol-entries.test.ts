import assert from "node:assert/strict";
import test from "node:test";

import {
  applyCcrProtocolInstruction,
  resolveCcrRetrieveToolName,
  CCR_PROTOCOL_MARKER_SENTINEL,
} from "../../open-sse/services/compression/engines/ccr/protocolInstruction.ts";

const name = "gateway__omniroute_ccr_retrieve";
const tools = [null, 42, { function: false }, { name: 3, function: { name } }];
const content = [
  null,
  "ignored",
  { text: false },
  { text: "[CCR retrieve hash=abcdef0123456789abcdef01 chars=40]" },
];

test("mixed tools preserve the first supported nested name and flat precedence", () => {
  assert.equal(resolveCcrRetrieveToolName({ tools }), name);
  assert.equal(
    resolveCcrRetrieveToolName({ tools: [{ name, function: { name: "omniroute_ccr_retrieve" } }] }),
    name
  );
});
test("mixed content triggers one instruction without changing the original messages", () => {
  const messages = Object.freeze([null, { role: "user", content }]);
  const result = applyCcrProtocolInstruction({ tools, messages });
  assert.equal(result.injected, true);
  assert.equal(messages.length, 2);
  const replay = applyCcrProtocolInstruction(result.body);
  assert.equal(replay.injected, false);
  assert.equal(replay.body, result.body);
});
test("an existing sentinel in a mixed content array prevents reinjection", () => {
  const body = {
    tools,
    messages: [{ content: [...content, { text: CCR_PROTOCOL_MARKER_SENTINEL }] }],
  };
  assert.equal(applyCcrProtocolInstruction(body).body, body);
});

test("callable entries retain their advertised names in both tool shapes", () => {
  function omniroute_ccr_retrieve() {}
  assert.equal(
    resolveCcrRetrieveToolName({ tools: [omniroute_ccr_retrieve] }),
    "omniroute_ccr_retrieve"
  );
  assert.equal(
    resolveCcrRetrieveToolName({ tools: [{ function: omniroute_ccr_retrieve }] }),
    "omniroute_ccr_retrieve"
  );
});
