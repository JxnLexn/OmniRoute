import assert from "node:assert/strict";
import test from "node:test";

import { renderStructuredTable } from "../../../open-sse/services/compression/engines/rtk/renderers/structuredTable.ts";
import type { CommandDetectionResult } from "../../../open-sse/services/compression/engines/rtk/renderers/types.ts";

const detection: CommandDetectionResult = {
  type: "generic",
  command: null,
  category: "generic",
  confidence: 1,
  matchedPatterns: [],
};

for (const row of [null, 0, "text", [{ name: "nested" }]]) {
  test(`keeps input unchanged when a row is ${JSON.stringify(row)}`, () => {
    const text = JSON.stringify([{ name: "a" }, row, { name: "b" }]);
    assert.deepEqual(renderStructuredTable(text, detection), {
      text,
      changed: false,
      renderer: "",
    });
  });
}

test("renders embedded object rows with scalar cells and skips nested columns", () => {
  const rows = [
    { name: "a", active: false, meta: { id: 1 } },
    { name: "b", active: true, meta: { id: 2 } },
  ];
  const input = `result: ${JSON.stringify(rows)}\nend`;
  assert.equal(renderStructuredTable(input, detection).text, "name\tactive\na\tfalse\nb\ttrue");
});
