import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { CLAUDE_CODE_CLIENT_VERSION } from "../../src/shared/constants/claudeCodeClient.ts";
import { resolveProviderUserAgentOverride } from "../../open-sse/executors/providerUserAgentOverride.ts";

const ENV_EXAMPLE = path.join(import.meta.dirname, "../../.env.example");

function activeEnvExampleValue(key: string): string | null {
  for (const line of fs.readFileSync(ENV_EXAMPLE, "utf8").split(/\r?\n/)) {
    const m = line.match(new RegExp(`^${key}=(.*)$`));
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

test("#15740: .env.example must not actively pin CLAUDE_USER_AGENT to an older version", () => {
  const ua = activeEnvExampleValue("CLAUDE_USER_AGENT");
  if (ua === null) return;
  const v = ua.match(/claude-cli\/(\d+\.\d+\.\d+)/)?.[1];
  assert.equal(v, CLAUDE_CODE_CLIENT_VERSION);
});

test("#15740: stale claude-cli env UA older than the pin is ignored for claude", () => {
  assert.equal(
    resolveProviderUserAgentOverride("claude", "claude-cli/2.1.258 (external, cli)"),
    null
  );
  assert.equal(
    resolveProviderUserAgentOverride(
      "claude",
      `claude-cli/${CLAUDE_CODE_CLIENT_VERSION} (external, cli)`
    ),
    `claude-cli/${CLAUDE_CODE_CLIENT_VERSION} (external, cli)`
  );
  assert.equal(
    resolveProviderUserAgentOverride("claude", "claude-cli/9.9.9 (external, cli)"),
    "claude-cli/9.9.9 (external, cli)"
  );
});

test("#15740: custom and non-claude UAs stay honored", () => {
  assert.equal(resolveProviderUserAgentOverride("claude", "my-agent/2.0"), "my-agent/2.0");
  assert.equal(
    resolveProviderUserAgentOverride("codex", "claude-cli/2.1.258 (external, cli)"),
    "claude-cli/2.1.258 (external, cli)"
  );
  assert.equal(resolveProviderUserAgentOverride("claude", ""), null);
  assert.equal(resolveProviderUserAgentOverride("claude", undefined), null);
});

// Fresh processes keep the module cache and version refresh state independent.
function checkProductionImport(source: string) {
  const result = spawnSync(process.execPath, ["--import", "tsx/esm", "--input-type=module"], {
    cwd: path.resolve(import.meta.dirname, "../.."),
    env: {
      ...process.env,
      NODE_ENV: "production",
      NODE_TEST_CONTEXT: undefined,
      VITEST: undefined,
      OMNIROUTE_STORE_EDITION: "0",
      CLAUDE_CODE_CLIENT_VERSION: undefined,
    },
    encoding: "utf8",
    input:
      `
 import assert from "node:assert/strict";
 let requests=0;
 globalThis.fetch=async () => {
   requests++;
   return Response.json({version:"2.1.347"});
 };
 ` + source,
  });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
}

test("provider UA lookup stays lazy and compares against the live Claude version", () => {
  checkProductionImport(`
 const {resolveProviderUserAgentOverride:resolve}=await import("./open-sse/executors/providerUserAgentOverride.ts");
 assert.equal(requests,0);
 assert.equal(resolve("claude"," "),null);
 assert.equal(resolve("claude"," custom "),"custom");
 assert.equal(resolve("codex","claude-cli/1.0.0"),"claude-cli/1.0.0");
 assert.equal(requests,0);
 assert.equal(resolve("claude","claude-cli/1.0.0"),null);
 assert.equal(requests,1);
 process.env.CLAUDE_CODE_CLIENT_VERSION="8.2.3";
 assert.equal(resolve("CLAUDE","claude-cli/8.2.2 (external, cli)"),null);
 assert.equal(resolve("claude","claude-cli/8.2.3"),"claude-cli/8.2.3");
 process.env.CLAUDE_CODE_CLIENT_VERSION="8.3.0";
 assert.equal(resolve("claude","claude-cli/8.2.3"),null);
 assert.equal(requests,1);
 `);
});

test("compatible identity initializes the SDK snapshot once and keeps getters live", () => {
  checkProductionImport(`
 const identity=await import("./open-sse/config/claudeCodeCompatibleIdentity.ts");
 assert.equal(requests,1);
 const snapshot=identity.CLAUDE_CODE_COMPATIBLE_USER_AGENT;
 assert.equal(snapshot,"claude-cli/"+identity.CLAUDE_CODE_COMPATIBLE_VERSION+" (external, sdk-cli)");
 process.env.CLAUDE_CODE_CLIENT_VERSION="8.2.3";
 assert.equal(identity.getClaudeCodeCompatibleVersion(),"8.2.3");
 assert.equal(identity.getClaudeCodeUserAgent("sdk-cli"),"claude-cli/8.2.3 (external, sdk-cli)");
 assert.equal(identity.CLAUDE_CODE_COMPATIBLE_USER_AGENT,snapshot);
 assert.equal(requests,1);
 `);
});
