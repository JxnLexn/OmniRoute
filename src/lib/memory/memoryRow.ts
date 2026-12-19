import type { Memory, MemoryType } from "./types";

export interface MemoryRow {
  id: string;
  api_key_id: string;
  session_id: string | null;
  type: MemoryType;
  key: string | null;
  content: string;
  metadata: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
  // TV6 typed-decay columns (migration 111). Optional so a pre-migration row still maps.
  access_count?: number | null;
  last_accessed_at?: string | null;
}

// Helper function to safely parse JSON strings
export function parseMemoryMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "string" || value.trim() === "") {
    return {};
  }
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function rowToMemory(row: MemoryRow): Memory {
  return {
    id: String(row.id),
    apiKeyId: String(row.api_key_id),
    sessionId: typeof row.session_id === "string" ? row.session_id : "",
    type: row.type as MemoryType,
    key: typeof row.key === "string" ? row.key : "",
    content: String(row.content),
    metadata: parseMemoryMetadata(row.metadata),
    createdAt: new Date(String(row.created_at)),
    updatedAt: new Date(String(row.updated_at)),
    expiresAt: row.expires_at ? new Date(String(row.expires_at)) : null,
    accessCount: typeof row.access_count === "number" ? row.access_count : 0,
    lastAccessedAt: row.last_accessed_at ? new Date(String(row.last_accessed_at)) : null,
  };
}
