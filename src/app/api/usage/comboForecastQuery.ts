import { z } from "zod";

export function comboForecastSchema(defaultRange: "7d" | "24h") {
  return z.object({
    range: z.enum(["1h", "24h", "7d", "30d"]).default(defaultRange),
    horizon: z.enum(["24h", "7d", "30d"]).default("30d"),
    comboId: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
      .optional(),
  });
}

export function readComboForecastQuery(searchParams: URLSearchParams) {
  return {
    range: searchParams.get("range") || undefined,
    horizon: searchParams.get("horizon") || undefined,
    comboId: searchParams.get("comboId") || undefined,
  };
}
