import { getDbInstance } from "./core";
import { readCallArtifact, type CallLogArtifact } from "../usage/callLogArtifacts.ts";

/** Select the earliest logged path per correlation before checking file availability.
 * Read each artifact only when the caller is ready to process it. */
export function* iterateConversationTurnArtifacts(
  correlationIds: readonly string[]
): Generator<CallLogArtifact | null, void, void> {
  if (correlationIds.length === 0) return;

  const db = getDbInstance();
  const placeholders = correlationIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT correlation_id, artifact_relpath FROM call_logs
       WHERE correlation_id IN (${placeholders}) AND artifact_relpath IS NOT NULL
       ORDER BY timestamp ASC`
    )
    .all(...correlationIds) as Array<{ correlation_id: string; artifact_relpath: string }>;

  // A retry/combo-fallback attempt can share one correlation_id across a few
  // call_logs rows; they all carry the same client-facing request body, so
  // any one artifact is a valid content source — keep the first.
  const artifactPathByCorrelationId = new Map<string, string>();
  for (const row of rows) {
    if (!artifactPathByCorrelationId.has(row.correlation_id)) {
      artifactPathByCorrelationId.set(row.correlation_id, row.artifact_relpath);
    }
  }

  for (const relPath of artifactPathByCorrelationId.values()) {
    const { artifact, state } = readCallArtifact(relPath);
    if (state !== "ready") continue;
    yield artifact;
  }
}
