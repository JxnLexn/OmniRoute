import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const previous = process.env.DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), "provider-rule-errors-"));
process.env.DATA_DIR = dir;

const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const routes = {
  "interception-rules":
    await import("../../src/app/api/providers/[id]/interception-rules/route.ts"),
  "param-filters": await import("../../src/app/api/providers/[id]/param-filters/route.ts"),
};

test.after(() => {
  resetDbInstance();
  if (previous === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previous;
  rmSync(dir, { recursive: true, force: true });
});

for (const [path, route] of Object.entries(routes)) {
  for (const method of ["GET", "PUT", "DELETE"] as const) {
    test(`${method} ${path} maps a rejected provider lookup to a JSON error`, async () => {
      const request = new Request(`http://localhost/api/providers/example/${path}`, {
        method,
        ...(method === "PUT"
          ? { body: "{}", headers: { "Content-Type": "application/json" } }
          : {}),
      });
      const failure =
        method === "GET" ? new Error("lookup failed") : method === "PUT" ? "lookup failed" : null;
      const params = Promise.reject<{ id: string }>(failure);
      // Observe the rejection while the handler awaits management auth.
      await Promise.allSettled([params]);
      const response = await route[method](request, { params });
      assert.equal(response.status, 500);
      const body: unknown = await response.json();
      assert.ok(body && typeof body === "object" && "error" in body);
      const { error } = body;
      assert.ok(error && typeof error === "object" && "message" in error);
      assert.ok(typeof error.message === "string" && error.message.length > 0);
      if (failure !== null) assert.match(error.message, /lookup failed/);
    });
  }
}
