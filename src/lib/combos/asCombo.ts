import type { ComboLike } from "@omniroute/open-sse/services/combo/types.ts";

/** Adapt a persisted combo record to the runtime combo contract. */
export function asCombo(record: Record<string, unknown>): ComboLike {
  return {
    ...record,
    name: String(record.name || ""),
    models: Array.isArray(record.models) ? record.models : [],
  };
}
