import assert from "node:assert/strict";
import { test } from "node:test";

import { cavemanCompress } from "../../open-sse/services/compression/caveman.ts";

test("Caveman warns once per invalid preserve pattern and continues checking later patterns", () => {
  const messages = [{ role: "user", content: "Keep this request intact." }];
  const { body, stats } = cavemanCompress(
    { messages },
    {
      enabled: true,
      preservePatterns: ["[", "request", "[", "("],
    }
  );
  assert.deepEqual(body.messages, messages);
  assert.ok(stats);
  const warnings = stats.validationWarnings;
  assert.ok(warnings);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /^Invalid preservePatterns regex ignored: \[ \(.+\)$/);
  assert.match(warnings[1], /^Invalid preservePatterns regex ignored: \( \(.+\)$/);
});
