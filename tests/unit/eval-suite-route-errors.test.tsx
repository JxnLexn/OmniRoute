// @vitest-environment node
import { expect, it, vi } from "vitest";

import { GET } from "@/app/api/evals/[suiteId]/route";
import { POST } from "@/app/api/evals/route";
import { getSuite, runSuite } from "@/lib/evals/evalRunner";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/evals", () => ({}));
vi.mock("@/lib/db/apiKeys", () => ({}));
vi.mock("@/lib/evals/runtime", () => ({}));
vi.mock("@/lib/evals/evalRunner", () => ({ getSuite: vi.fn(), runSuite: vi.fn() }));

function lookup() {
  return GET(new Request("http://localhost/api/evals/demo"), {
    params: Promise.resolve({ suiteId: "demo" }),
  });
}

it("returns the stored suite without dropping its cases", async () => {
  const suite = { id: "demo", cases: [{ id: "sample" }] };
  vi.mocked(getSuite).mockReturnValueOnce(suite);
  const response = await lookup();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(suite);
});

it("distinguishes a missing suite from a lookup failure", async () => {
  vi.mocked(getSuite).mockReturnValueOnce(null);
  const response = await lookup();
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Suite not found: demo" });
});

it("sanitizes non-Error lookup failures", async () => {
  vi.mocked(getSuite).mockImplementationOnce(() => {
    throw "lookup failed\n    at read (/tmp/demo.ts:1:2)";
  });
  const response = await lookup();
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "lookup failed" });
});

it.each(["{", "null", "[]"])("rejects invalid run input %s before execution", async (body) => {
  const response = await POST(new Request("http://localhost/api/evals", { method: "POST", body }));
  expect(response.status).toBe(400);
  expect(runSuite).not.toHaveBeenCalled();
});
