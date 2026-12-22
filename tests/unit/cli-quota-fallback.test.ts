import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { runQuotaCommand } from "../../bin/cli/commands/quota.mjs";
import { t as translate } from "../../bin/cli/i18n.mjs";

async function quota(
  t: TestContext,
  options: { json?: boolean; output?: string; provider?: string },
  ...responses: Response[]
) {
  const paths: string[] = [];
  const lines: string[] = [];
  t.mock.method(console, "log", (line: string) => lines.push(line));
  const pending = [Response.json({ ok: true }), ...responses];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    paths.push(new URL(input instanceof Request ? input.url : input).pathname);
    const response = pending.shift();
    assert.ok(response);
    return response;
  });
  assert.equal(await runQuotaCommand(options), 0);
  const expected = ["/api/health", "/api/quota"];
  if (responses.length === 2) expected.push("/api/v1/providers");
  assert.deepEqual(paths, expected);
  return lines.join("\n");
}

test("quota filters table rows case-insensitively and counts only matching providers", async (t) => {
  const output = await quota(
    t,
    { provider: "PHA" },
    Response.json({
      providers: [
        { provider: "Alpha", used: 7, remaining: 93, reset: "tomorrow" },
        { provider: "Beta", used: 12, quota: 88 },
      ],
    })
  );
  assert.match(output, /Alpha\s+7\s+93\s+tomorrow/);
  assert.doesNotMatch(output, /Beta/);
  assert.match(output, /Total: 1 providers/);
});

test("quota preserves a successful JSON response including reported zeros", async (t) => {
  const data = { providers: [{ provider: "Alpha", quota: 0, used: 0 }], updatedAt: "2026-01-01" };
  assert.deepEqual(JSON.parse(await quota(t, { json: true }, Response.json(data))), data);
});

test("quota maps provider names, remaining counts and defaults after malformed quota JSON", async (t) => {
  const output = await quota(
    t,
    { output: "json" },
    new Response("invalid"),
    Response.json([
      { id: "a", name: "Alpha", quota: 50, remaining: 10, used: 3, resetAt: "tomorrow" },
      { id: "b", remaining: 22 },
      { id: "c" },
    ])
  );
  assert.deepEqual(JSON.parse(output), {
    providers: [
      { provider: "Alpha", quota: 50, used: 3, reset: "tomorrow" },
      { provider: "b", quota: 22, used: 0, reset: "N/A" },
      { provider: "c", quota: "N/A", used: 0, reset: "N/A" },
    ],
  });
});

test("quota emits a structured error when neither endpoint supplies data", async (t) => {
  const output = await quota(
    t,
    { json: true },
    new Response(null, { status: 404 }),
    new Response(null, { status: 503 })
  );
  assert.deepEqual(JSON.parse(output), { error: "No quota data" });
});

test("quota distinguishes an empty catalog from unavailable table data", async (t) => {
  const output = await quota(t, {}, Response.json({ providers: [] }));
  assert.match(output, /Total: 0 providers/);
  assert.ok(!output.includes(translate("quota.noData")));
});

test("quota shows the localized no-data message when the fallback has an invalid shape", async (t) => {
  const output = await quota(
    t,
    {},
    new Response(null, { status: 503 }),
    Response.json({ items: [] })
  );
  assert.equal(output, translate("quota.noData"));
});
