"use client";

import { useTranslations } from "next-intl";

const MEMORY_TYPES = ["factual", "episodic", "procedural", "semantic"] as const;
export type MemoryType = (typeof MEMORY_TYPES)[number];
const validTypes = new Set<string>(MEMORY_TYPES);

export function isMemoryType(value: unknown): value is MemoryType {
  return typeof value === "string" && validTypes.has(value);
}

export default function MemoryTypeOptions() {
  const t = useTranslations("memory");
  return MEMORY_TYPES.map((type) => (
    <option key={type} value={type}>
      {t(type)}
    </option>
  ));
}
