import { z } from "zod";
import { MemoryType } from "./types";

export function createMemoryUpdateSchema() {
  return z
    .object({
      type: z.nativeEnum(MemoryType).optional(),
      key: z.string().min(1).optional(),
      content: z.string().min(1).optional(),
      metadata: z.record(z.string(), z.unknown()).optional(),
    })
    .strict();
}
