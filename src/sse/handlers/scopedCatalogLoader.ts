import {
  getActiveSyncedCatalog,
  type ActiveSyncedCatalog,
} from "@/lib/db/models/activeSyncedCatalog";

export type CatalogLoader = (providerId: string) => Promise<ActiveSyncedCatalog>;

// Each consumer owns a separate cache, even when both use the same request scope.
export function createScopedCatalogLoader() {
  const catalogByScope = new WeakMap<object, Map<string, Promise<ActiveSyncedCatalog>>>();

  return function load(
    scope: object,
    providerId: string,
    loadCatalog: CatalogLoader = getActiveSyncedCatalog
  ): Promise<ActiveSyncedCatalog> {
    let byProvider = catalogByScope.get(scope);
    if (!byProvider) {
      byProvider = new Map();
      catalogByScope.set(scope, byProvider);
    }
    let pending = byProvider.get(providerId);
    if (!pending) {
      pending = loadCatalog(providerId);
      byProvider.set(providerId, pending);
    }
    return pending;
  };
}
