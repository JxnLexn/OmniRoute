import { isStaleClaudeCliUserAgent } from "../config/claudeCodeVersionPolicy.ts";

/**
 * Resolve the `<PROVIDER>_USER_AGENT` env override for a provider.
 * Returns null when there is no override, or when the provider is `claude` and the
 * override is a `claude-cli/X.Y.Z` string older than the pinned Claude Code version:
 * stale `.env` files bootstrapped from an old `.env.example` (#15740) would otherwise
 * pin the wire UA below Anthropic's per-model minimum-version gate. Custom UAs and
 * newer claude-cli versions stay honored.
 */
export function resolveProviderUserAgentOverride(
  providerId: string,
  envValue: string | undefined
): string | null {
  const ua = envValue?.trim();
  if (!ua) return null;
  if (providerId.toLowerCase() !== "claude") return ua;
  return isStaleClaudeCliUserAgent(ua) ? null : ua;
}
