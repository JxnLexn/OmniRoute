import { getDbInstance } from "./core";
import { discardAgentSessionMessageAttempt } from "./agentSessionMessages";

/**
 * Only a tracked attempt can own a stored turn. Skip DB acquisition otherwise.
 * Discard synchronously so a late save sees the discarded sequence immediately.
 * Report storage failures to the caller without interrupting request cleanup.
 */
export function tryDiscardSessionTurnAttempt(
  requestKey: string | undefined,
  attemptSeq: number | undefined
): { error: unknown } | null {
  if (!requestKey || attemptSeq === undefined) return null;
  try {
    discardAgentSessionMessageAttempt(getDbInstance(), requestKey, attemptSeq);
    return null;
  } catch (error) {
    return { error };
  }
}
