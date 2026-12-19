// Retain stale entries for five TTLs. Fetchers enforce freshness on read.
export function scheduleQuotaCacheCleanup<T extends { fetchedAt: number }>(
  cache: Map<string, T>,
  ttlMs: number
): void {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of cache) {
      if (now - entry.fetchedAt > ttlMs * 5) cache.delete(key);
    }
  }, 5 * 60_000);

  if (timer && typeof timer === "object" && "unref" in timer) timer.unref?.();
}
