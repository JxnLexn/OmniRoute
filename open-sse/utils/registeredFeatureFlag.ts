// The server feature-flag resolver (DB override > env > definition default) is
// published on globalThis by src/shared/utils/featureFlagResolverBridge.ts under
// this process-wide symbol. Reading it here keeps open-sse free of a new src
// import (boundary ratchet).
const FEATURE_FLAG_RESOLVER_KEY = Symbol.for("omniroute.featureFlagResolver");

type ResolverStore = typeof globalThis & { [FEATURE_FLAG_RESOLVER_KEY]?: unknown };
type EnvLike = Record<string, string | undefined>;

function isResolver(value: unknown): value is (flag: string) => unknown {
  return typeof value === "function";
}

/**
 * Resolve a boolean feature flag from open-sse. Without a registered server
 * resolver the environment variable decides. Fails closed when the resolver throws.
 */
export function isRegisteredFeatureFlagEnabled(
  key: string,
  env: EnvLike = typeof process === "undefined" ? {} : process.env
): boolean {
  try {
    const store: ResolverStore = globalThis;
    const resolver = store[FEATURE_FLAG_RESOLVER_KEY];
    if (isResolver(resolver)) {
      return resolver(key) === true;
    }
    const raw = env[key];
    return raw === "true" || raw === "1" || raw === "yes";
  } catch {
    return false;
  }
}
