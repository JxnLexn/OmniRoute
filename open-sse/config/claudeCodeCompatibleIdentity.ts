import { getClaudeCodeUserAgent } from "./claudeCodeVersionPolicy.ts";

export {
  CLAUDE_CODE_COMPATIBLE_VERSION,
  CLAUDE_CODE_COMPATIBLE_STAINLESS_PACKAGE_VERSION,
  CLAUDE_CODE_COMPATIBLE_STAINLESS_RUNTIME_VERSION,
  getClaudeCodeCompatibleVersion,
} from "./claudeCodeVersionPolicy.ts";

/** Module-load snapshot. Wire UA uses getClaudeCodeUserAgent("sdk-cli"). */
export const CLAUDE_CODE_COMPATIBLE_USER_AGENT = getClaudeCodeUserAgent("sdk-cli");
export { getClaudeCodeUserAgent };

const CONTEXT_1M_NATIVE_MODELS = [
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-haiku-5-5",
];

export function modelHasNativeContext1m(model: string | null | undefined): boolean {
  const normalizedModel = String(model || "")
    .trim()
    .toLowerCase()
    .replace(/^.*?(?=claude-)/, "")
    .replace(/(\d)\.(\d)/g, "$1-$2")
    .replace(/-\d{8}$/, "");

  return CONTEXT_1M_NATIVE_MODELS.some(
    (supported) =>
      normalizedModel === supported ||
      (normalizedModel.startsWith(`${supported}-`) &&
        !/^\d/.test(normalizedModel.slice(supported.length + 1)))
  );
}
