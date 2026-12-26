import {
  BACKGROUND_REFRESH_RETRY_AFTER_FAILURE_MS,
  canStartBackgroundRefresh,
  canStartClientVersionLookup,
  type ClientVersionLookup,
} from "@/shared/utils/backgroundRefresh";

// Check provider state only on the server. Store gating comes last, after
// the provider has ruled out fresh, in-flight and throttled lookups.
export function shouldRefreshPinnedVersion(
  isDue: () => boolean,
  lookup?: ClientVersionLookup
): boolean {
  return (
    canStartBackgroundRefresh() &&
    !process.env.NODE_TEST_CONTEXT &&
    isDue() &&
    (lookup === undefined || canStartClientVersionLookup(lookup))
  );
}

// Even an older answer counts as a successful check for the full TTL.
export function nextVersionRefreshAt(resolved: string | null, ttlMs: number): number {
  return Date.now() + (resolved ? ttlMs : BACKGROUND_REFRESH_RETRY_AFTER_FAILURE_MS);
}

export function compareDottedTriple(left: string, right: string): number {
  const leftParts = left.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const rightParts = right.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (leftParts[i] !== rightParts[i]) return leftParts[i] - rightParts[i];
  }
  return 0;
}
