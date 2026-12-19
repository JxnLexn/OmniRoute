import { z } from "zod";

export function createComboUsageQueryParser(comboId: z.ZodString) {
  const querySchema = z.object({
    range: z.enum(["1h", "24h", "7d", "30d"]).default("24h"),
    horizon: z.enum(["24h", "7d", "30d"]).default("30d"),
    comboId: comboId.optional(),
    taskType: z.string().trim().min(1).max(64).optional(),
  });

  return (request: Request) => {
    const { searchParams } = new URL(request.url);
    return querySchema.safeParse({
      range: searchParams.get("range") || undefined,
      horizon: searchParams.get("horizon") || undefined,
      comboId: searchParams.get("comboId") || undefined,
      taskType: searchParams.get("taskType") || undefined,
    });
  };
}
