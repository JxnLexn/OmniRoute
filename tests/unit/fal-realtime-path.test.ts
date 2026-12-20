import assert from "node:assert/strict";
import test from "node:test";

import { falRealtimePath } from "../../open-sse/config/falEndpoint.ts";

const documented = "fal-ai/fast-lcm-diffusion";

test("only documented endpoints get a fallback for absent or non-string realtime paths", () => {
  for (const value of [undefined, null, "/live", {}, { path: 42 }, { path: ["/live"] }]) {
    const openapi = { "x-fal-realtime": value };
    assert.equal(falRealtimePath({ endpoint_id: documented, openapi }), documented + "/realtime");
    assert.equal(falRealtimePath({ endpoint_id: "publisher/app", openapi }), null);
  }
});

test("explicit realtime paths take precedence and must pass path validation", () => {
  const resolve = (path: string) =>
    falRealtimePath({
      endpoint_id: documented,
      openapi: { "x-fal-realtime": { path } },
    });
  assert.equal(resolve("/live/v2"), documented + "/live/v2");
  for (const path of ["", "live", "/live//v2"]) {
    assert.throws(() => resolve(path), /Invalid documented fal realtime path/);
  }
});
