import assert from "node:assert/strict";
import test from "node:test";
import { Command } from "commander";

import { registerDashboard } from "../../bin/cli/commands/dashboard.mjs";

for (const [scenario, flag, env, expected] of [
  ["explicit port overrides PORT", "3000", "9999", 3000],
  ["PORT supplies the port without a flag", undefined, "20129", 20129],
  ["neither source is set", undefined, undefined, 20128],
  ["the lowest valid port is accepted", "1", undefined, 1],
  ["the highest valid port is accepted", "65535", undefined, 65535],
  ["a nonnumeric flag uses the default", "abc", undefined, 20128],
  ["zero uses the default", "0", undefined, 20128],
  ["a negative port uses the default", "-1", undefined, 20128],
  ["the first out-of-range port uses the default", "65536", undefined, 20128],
  ["an invalid PORT uses the default", undefined, "70000", 20128],
  ["an empty PORT uses the default", undefined, "", 20128],
] as const) {
  test(`dashboard --url: ${scenario}`, async (t) => {
    const original = process.env.PORT;
    t.after(() => {
      if (original === undefined) delete process.env.PORT;
      else process.env.PORT = original;
    });
    if (env === undefined) delete process.env.PORT;
    else process.env.PORT = env;

    const program = new Command().exitOverride();
    registerDashboard(program);
    const log = t.mock.method(console, "log", () => {});
    const args = ["dashboard", "--url"];
    if (flag !== undefined) args.push("--port", flag);
    await program.parseAsync(args, { from: "user" });

    assert.equal(log.mock.callCount(), 1);
    assert.deepEqual(log.mock.calls[0].arguments, [`http://localhost:${expected}`]);
  });
}
