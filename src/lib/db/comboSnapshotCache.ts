/** Share pending combo reads within one cache while honoring the database write version. */
export function createComboSnapshotCache(ttlMs: number) {
  let cached: Promise<unknown[]> | null = null;
  let cachedAt = 0;
  let cachedVersion = -1;

  async function getCombosCached(): Promise<unknown[]> {
    const now = Date.now();
    const { getCombos } = await import("@/lib/db/combos");
    const { getCombosCacheVersion } = await import("@/lib/db/readCache");
    const version = getCombosCacheVersion();
    // A combo write (create/update/delete/reorder) bumps the shared version via
    // invalidateDbCache("combos"); when it no longer matches our snapshot we drop
    // the cached promise so the nested-combo expansion stops serving removed
    // targets/models within the 10s TTL window (#3147).
    if (version !== cachedVersion) {
      clearCombosCache();
    }
    if (cached && now - cachedAt < ttlMs) {
      return cached;
    }
    cachedAt = now;
    cachedVersion = version;
    // A rejected read must not stay cached for the TTL: drop it so the next caller reads again.
    const pending = getCombos();
    cached = pending;
    pending.catch(() => {
      if (cached === pending) clearCombosCache();
    });
    return pending;
  }

  function clearCombosCache() {
    cached = null;
    cachedAt = 0;
    cachedVersion = -1;
  }

  return { getCombosCached, clearCombosCache };
}
