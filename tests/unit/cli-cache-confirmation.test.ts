import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test, { type TestContext } from "node:test";
import { Command } from "commander";
import {
  registerCache,
  runCacheStatusCommand,
  runCacheClearCommand,
} from "../../bin/cli/commands/cache.mjs";
import { t as translate } from "../../bin/cli/i18n.mjs";

function setup(t: TestContext, response: Response | Error, health = 200) {
  const previous = process.env.OMNIROUTE_CLI_TOKEN;
  process.env.OMNIROUTE_CLI_TOKEN = "";
  t.after(() => {
    if (previous === undefined) delete process.env.OMNIROUTE_CLI_TOKEN;
    else process.env.OMNIROUTE_CLI_TOKEN = previous;
  });
  const requests: string[] = [];
  const output: string[] = [];
  const errors: string[] = [];
  t.mock.method(console, "log", (line: string) => output.push(line));
  t.mock.method(console, "error", (line: string) => errors.push(line));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    requests.push((init.method ?? "GET") + " " + path);
    if (path === "/api/health") return new Response(null, { status: health });
    if (response instanceof Error) throw response;
    return response;
  });
  return { requests, output, errors };
}

for (const answer of ["", "no", "yesterday", "Y", "yes"]) {
  test("omniroute cache clear checks the entire reply " + JSON.stringify(answer), async (t) => {
    const { requests, output, errors } = setup(t, new Response(null, { status: 204 }));
    t.mock.getter(process, "stdin", () => Readable.from([answer + "\n"]));
    const prompt: string[] = [];
    t.mock.method(process.stdout, "write", (chunk: string) => {
      prompt.push(chunk);
      return true;
    });
    assert.equal(await runCacheClearCommand(), 0);
    assert.match(prompt.join(""), /Clear all cached responses/);
    const confirmed = answer === "Y" || answer === "yes";
    assert.deepEqual(
      requests,
      confirmed ? ["GET /api/health", "POST /api/cache/clear"] : ["GET /api/health"]
    );
    assert.deepEqual(output, [translate(confirmed ? "cache.cleared" : "common.cancelled")]);
    assert.deepEqual(errors, []);
  });
}

for (const command of ["status", "clear"]) {
  test("omniroute cache " + command + " stops if the health check fails", async (t) => {
    const { requests, errors } = setup(t, Response.json({}), 503);
    const code =
      command === "clear"
        ? await runCacheClearCommand({ yes: true })
        : await runCacheStatusCommand();
    assert.equal(code, 1);
    assert.deepEqual(errors, [translate("cache.noServer")]);
    assert.deepEqual(requests, ["GET /api/health"]);
  });

  test("omniroute cache " + command + " reports a transport error without retrying", async (t) => {
    const { requests, errors } = setup(t, new Error("transport unavailable"));
    const code =
      command === "clear"
        ? await runCacheClearCommand({ yes: true })
        : await runCacheStatusCommand();
    assert.equal(code, 1);
    assert.equal(requests.length, 2);
    assert.match(errors.join(""), /transport unavailable/);
  });
}

test("omniroute cache clear --yes posts once and exits on a rejected clear", async (t) => {
  const { requests, errors, output } = setup(t, new Response(null, { status: 409 }));
  const cli = new Command();
  registerCache(cli);
  const stopped = new Error("exit");
  t.mock.method(process, "exit", (code: number) => {
    assert.equal(code, 1);
    throw stopped;
  });
  await assert.rejects(
    cli.parseAsync(["cache", "clear", "--yes"], { from: "user" }),
    (err) => err === stopped
  );
  assert.deepEqual(requests, ["GET /api/health", "POST /api/cache/clear"]);
  assert.deepEqual(errors, [translate("cache.clearFailed")]);
  assert.deepEqual(output, []);
});

for (const flags of [["--json"], ["--output", "json"]]) {
  test("omniroute cache stats preserves JSON via " + flags.join(" "), async (t) => {
    const data = { semanticHits: 1, signatureHits: 2, size: 0 };
    const { output, requests } = setup(t, Response.json(data));
    const cli = new Command().option("--output <format>");
    registerCache(cli);
    await cli.parseAsync(["cache", "stats", ...flags], { from: "user" });
    assert.deepEqual(requests, ["GET /api/health", "GET /api/cache/stats"]);
    assert.deepEqual(JSON.parse(output.join("")), data);
  });
}

test("omniroute cache status defaults missing counters to zero and omits absent size", async (t) => {
  const { output } = setup(t, Response.json({}));
  assert.equal(await runCacheStatusCommand(), 0);
  const text = output.join("\n");
  assert.match(text, /Semantic hits:\s+0/);
  assert.match(text, /Signature hits:\s+0/);
  assert.doesNotMatch(text, /Size:/);
});

test("omniroute cache status displays an explicit zero size", async (t) => {
  const { output } = setup(t, Response.json({ semanticHits: 5, signatureHits: 7, size: 0 }));
  assert.equal(await runCacheStatusCommand(), 0);
  assert.match(output.join("\n"), /Semantic hits:\s+5\s+Signature hits:\s+7\s+Size:\s+0/);
});

test("omniroute cache status reports a missing route without suggesting login", async (t) => {
  const { output } = setup(t, new Response(null, { status: 404 }));
  assert.equal(await runCacheStatusCommand(), 0);
  assert.match(output.join(""), /HTTP 404/);
  assert.doesNotMatch(output.join(""), /auth login/);
});
