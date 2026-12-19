import { createComboSnapshotCache } from "@/lib/db/comboSnapshotCache";
import { FallbackBackend, getUpstreamProxyConfig } from "@/lib/db/upstreamProxy";

/**
 * Module-level cache for upstream proxy config (shared across all requests).
 * 10s TTL prevents per-request DB lookups while staying fresh enough for setting changes.
 */
type UpstreamProxyConfigCacheEntry = {
  mode: string;
  enabled: boolean;
  cliproxyapiModelMapping: Record<string, unknown> | null;
  // #dario: retry-leg backend when mode === "fallback".
  fallbackBackend: FallbackBackend;
  ts: number;
};

const _proxyConfigCache = new Map<string, UpstreamProxyConfigCacheEntry>();
const PROXY_CONFIG_CACHE_TTL = 10_000;

// Share the nested-combo snapshot across requests handled by this module.
export const { getCombosCached, clearCombosCache } = createComboSnapshotCache(10_000);

export function clearUpstreamProxyConfigCache(providerId?: string) {
  if (providerId) {
    _proxyConfigCache.delete(providerId);
    return;
  }
  _proxyConfigCache.clear();
}

export async function getUpstreamProxyConfigCached(providerId: string) {
  const cached = _proxyConfigCache.get(providerId);
  if (cached && Date.now() - cached.ts < PROXY_CONFIG_CACHE_TTL) return cached;
  let failed = false;
  const cfg = await getUpstreamProxyConfig(providerId).catch((error) => {
    // Return the native default for this call only; caching it would route a provider that is set
    // to the upstream proxy straight to the provider for the whole TTL after one failed read.
    failed = true;
    console.warn(
      `[UPSTREAM_PROXY] config read failed for ${providerId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return null;
  });
  const result: UpstreamProxyConfigCacheEntry = cfg
    ? {
        mode: cfg.mode,
        enabled: cfg.enabled,
        cliproxyapiModelMapping: cfg.cliproxyapiModelMapping ?? null,
        fallbackBackend: cfg.fallbackBackend,
        ts: Date.now(),
      }
    : {
        mode: "native" as const,
        enabled: false,
        cliproxyapiModelMapping: null,
        fallbackBackend: "cliproxyapi" as const,
        ts: Date.now(),
      };
  if (!failed) _proxyConfigCache.set(providerId, result);
  return result;
}
