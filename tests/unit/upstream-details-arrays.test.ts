import assert from "node:assert/strict";
import test from "node:test";

import {
  sanitizePassthroughUpstreamDetails,
  sanitizeUpstreamDetails,
} from "../../open-sse/utils/errorSanitization.ts";

for (const sanitize of [sanitizeUpstreamDetails, sanitizePassthroughUpstreamDetails]) {
  test(`${sanitize.name} limits each nested detail array independently`, () => {
    const values = Array.from({ length: 35 }, (_, index) => index);
    const input = Object.freeze([Object.freeze(values), false, undefined, ...values]);
    assert.deepEqual(sanitize(input), [values.slice(0, 32), false, null, ...values.slice(0, 29)]);
  });
}

test("nested details retain the selected multiline policy", () => {
  const details = [["please retry\ntry again later"]];
  assert.deepEqual(sanitizeUpstreamDetails(details), [["please retry"]]);
  assert.deepEqual(sanitizePassthroughUpstreamDetails(details), details);
});
