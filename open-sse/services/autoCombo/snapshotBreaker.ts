import { getCircuitBreaker } from "../../../src/shared/utils/circuitBreaker.ts";

export type BreakerState = "CLOSED" | "HALF_OPEN" | "OPEN";

export interface BreakerInspectionState {
  state: string;
  reachable: boolean;
}

function readLiveBreakerState(provider: string): BreakerInspectionState {
  const breaker = getCircuitBreaker(provider);
  return { state: String(breaker.getStatus().state), reachable: breaker.canExecute() };
}

/** Live candidate inspection exposes all states and propagates breaker errors. */
export function readLiveBreakerStates(
  accountCandidates: Iterable<{ providerId: string }>,
  readBreakerState?: (provider: string) => BreakerInspectionState
): Map<string, BreakerInspectionState> {
  // Circuit breakers are provider-scoped, so inspecting them once per candidate
  // was redundant and could also observe inconsistent lazy transitions mid-list.
  const breakerByProvider = new Map<string, BreakerInspectionState>();
  const readBreaker = readBreakerState ?? readLiveBreakerState;
  for (const candidate of accountCandidates) {
    if (!breakerByProvider.has(candidate.providerId)) {
      breakerByProvider.set(candidate.providerId, readBreaker(candidate.providerId));
    }
  }
  return breakerByProvider;
}

/**
 * Build-time breaker state per provider. Any other state (e.g. DEGRADED) and a
 * failed lookup leave the provider absent, so it scores neutral.
 */
export function readBreakerStates(providers: Iterable<string>): Map<string, BreakerState> {
  const states = new Map<string, BreakerState>();
  for (const provider of providers) {
    try {
      const state = getCircuitBreaker(provider).getStatus().state as string;
      if (state === "OPEN" || state === "HALF_OPEN" || state === "CLOSED") {
        states.set(provider, state);
      }
    } catch {
      // An unreadable breaker leaves the provider neutral.
    }
  }
  return states;
}

/** Snapshot health factor: OPEN 0, CLOSED 1, HALF_OPEN or unknown 0.5 (neutral). */
export function snapshotHealthFactor(
  states: ReadonlyMap<string, BreakerState> | undefined,
  provider: string
): number {
  const state = states?.get(provider);
  return state === "OPEN" ? 0 : state === "CLOSED" ? 1 : 0.5;
}
