import {
  CLAUDE_CODE_CLIENT_VERSION,
  CLAUDE_CODE_RUNTIME_VERSION,
  CLAUDE_CODE_SDK_PACKAGE_VERSION,
  getClaudeCodeClientVersion,
  getClaudeCodeUserAgent,
} from "@/shared/constants/claudeCodeClient";

export const CLAUDE_CODE_COMPATIBLE_VERSION = CLAUDE_CODE_CLIENT_VERSION;
export function getClaudeCodeCompatibleVersion(): string {
  return getClaudeCodeClientVersion();
}
export { getClaudeCodeUserAgent };
export const CLAUDE_CODE_COMPATIBLE_STAINLESS_PACKAGE_VERSION = CLAUDE_CODE_SDK_PACKAGE_VERSION;
export const CLAUDE_CODE_COMPATIBLE_STAINLESS_RUNTIME_VERSION = CLAUDE_CODE_RUNTIME_VERSION;

const CLAUDE_CLI_UA = /^claude-cli\/(\d+)\.(\d+)\.(\d+)/;

function parseVersion(v: string): number[] {
  return v.split(".").map((n) => Number.parseInt(n, 10) || 0);
}

function isOlder(a: number[], b: number[]): boolean {
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

/** Consult the live version only for a recognizable Claude CLI user agent. */
export function isStaleClaudeCliUserAgent(ua: string): boolean {
  const m = ua.match(CLAUDE_CLI_UA);
  if (!m) return false;
  const pinned = parseVersion(getClaudeCodeCompatibleVersion());
  return isOlder([Number(m[1]), Number(m[2]), Number(m[3])], pinned);
}
