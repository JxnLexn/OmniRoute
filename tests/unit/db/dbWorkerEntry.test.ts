import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { scrubSystemApiKeySecretsInCopy } from "../../../src/lib/db/exportCopyRunner.ts";
import { resolveDbHealthWorker } from "../../../src/lib/db/healthCheckRunner.ts";

test("the packaged health worker beside the entry point wins over TypeScript sources", (t) => {
  const relative = "src/lib/db/healthCheckWorker.js";
  const workerFile = path.resolve(path.dirname(process.argv[1]), relative);
  const probes: string[] = [];
  t.mock.method(fs, "existsSync", (file: string) => {
    probes.push(file);
    return file === workerFile || file.endsWith(".ts");
  });

  assert.deepEqual(resolveDbHealthWorker(), { workerFile, execArgv: [] });
  assert.deepEqual(probes, [path.resolve(relative), workerFile]);
});

test("source workers require the tsx loader", (t) => {
  const workerFile = path.resolve("src/lib/db/healthCheckWorker.ts");
  t.mock.method(fs, "existsSync", (file: string) => file === workerFile);
  assert.deepEqual(resolveDbHealthWorker(), { workerFile, execArgv: ["--import", "tsx/esm"] });
});

test("both runners report their own missing worker before starting a child", async (t) => {
  t.mock.method(fs, "existsSync", () => false);
  assert.throws(resolveDbHealthWorker, { message: "Database health worker is missing" });
  await assert.rejects(scrubSystemApiKeySecretsInCopy("unused.sqlite"), {
    message: "Database export worker is missing",
  });
});
