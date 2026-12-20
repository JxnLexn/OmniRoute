import assert from "node:assert/strict";
import test from "node:test";

import { resetDbInstance } from "../../src/lib/db/core.ts";
import {
  CODEX_PUBLIC_ERROR_MESSAGE,
  projectCodexPublicError,
} from "../../open-sse/utils/codexPublicError.ts";

test("public Codex errors retain allowlisted codes only for matching statuses", () => {
  const code = "usage_limit_reached";
  assert.deepEqual(projectCodexPublicError({ status: 429, code }), {
    message: CODEX_PUBLIC_ERROR_MESSAGE,
    type: "rate_limit_error",
    code,
  });
  assert.equal(projectCodexPublicError({ status: 502, code }).code, "upstream_server_error");
});

test("unknown and non-string Codex codes fall back to the HTTP classification", () => {
  for (const code of [undefined, null, 429, ["usage_limit_reached"], "private_detail"]) {
    assert.deepEqual(projectCodexPublicError({ status: 429, code }), {
      message: CODEX_PUBLIC_ERROR_MESSAGE,
      type: "rate_limit_error",
      code: "rate_limit_exceeded",
    });
  }
});
test.after(() => resetDbInstance());
