import type { ModelCapabilityEntry } from "../../modelsDevSync/transform";
import { getDbInstance } from "../core";

function isModalityList(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  const items: unknown[] = value;
  return items.every((item) => typeof item === "string");
}

function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function retainEquivalentSet(stored: unknown, incoming: string): string {
  if (typeof stored !== "string" || stored === incoming) return incoming;
  let before: unknown;
  let after: unknown;
  try {
    before = JSON.parse(stored);
    after = JSON.parse(incoming);
  } catch (error: unknown) {
    if (error instanceof SyntaxError) return incoming;
    throw error;
  }
  if (!isModalityList(before) || !isModalityList(after)) return incoming;
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  return beforeSet.size === afterSet.size && [...beforeSet].every((value) => afterSet.has(value))
    ? stored
    : incoming;
}

/** Read through the active transaction, not a possibly stale capabilities cache. */
export function preserveStoredModalitySets(
  provider: string,
  models: Record<string, ModelCapabilityEntry>
): Record<string, ModelCapabilityEntry> {
  const read = getDbInstance().prepare(
    "SELECT modalities_input, modalities_output FROM model_capabilities WHERE provider = ? AND model_id = ?"
  );
  return Object.fromEntries(
    Object.entries(models).map(([modelId, entry]) => {
      const row: unknown = read.get(provider, modelId);
      const stored = isRow(row) ? row : undefined;
      return [
        modelId,
        {
          ...entry,
          modalities_input: retainEquivalentSet(stored?.modalities_input, entry.modalities_input),
          modalities_output: retainEquivalentSet(
            stored?.modalities_output,
            entry.modalities_output
          ),
        },
      ];
    })
  );
}
