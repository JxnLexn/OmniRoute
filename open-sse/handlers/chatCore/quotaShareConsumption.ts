/** Quota-share accounting for completed chat responses. */
type QuotaContext = {
  apiKeyId: string | null | undefined;
  connectionId: string | null | undefined;
  provider: string | null | undefined;
  log?: { warn?: (...args: unknown[]) => void } | null;
};

type PricedResponse = QuotaContext & {
  model?: string | null | undefined;
  usage: unknown;
  estimatedCost: number;
};

export type StreamingQuotaShareArgs = QuotaContext & {
  model: string | null | undefined;
  streamUsage: unknown;
  streamStatus: number;
  billFailedUsage?: boolean;
  serviceTier?: string;
  calculateCost: (
    provider: string,
    model: string,
    usage: Record<string, number | undefined> | null | undefined,
    options: { serviceTier?: string }
  ) => Promise<number>;
};

type QuotaIds = { apiKeyId: string; connectionId: string };

export function hasQuotaShareIds(args: QuotaContext): args is QuotaContext & QuotaIds {
  return Boolean(args.apiKeyId && args.connectionId);
}

export async function scheduleQuotaShareConsumption(args: PricedResponse): Promise<void> {
  if (!hasQuotaShareIds(args)) return;
  return recordQuotaShareCompletion({ kind: "priced", args });
}

type Completion =
  | { kind: "priced"; args: PricedResponse & QuotaIds }
  | { kind: "stream"; args: StreamingQuotaShareArgs; ids: QuotaIds };

/** Schedule exactly one charge. Streams resolve their cost from final usage and service tier. */
export async function recordQuotaShareCompletion(completion: Completion): Promise<void> {
  try {
    const recorder = await import("@/lib/quota/spendRecorder");
    if (completion.kind === "stream") {
      const { args, ids } = completion;
      await recorder.recordStreamingConsumption(
        {
          ...ids,
          provider: args.provider,
          model: args.model,
          streamUsage: args.streamUsage,
          streamStatus: args.streamStatus,
          billFailedUsage: args.billFailedUsage,
          serviceTier: args.serviceTier,
        },
        { calculateCost: args.calculateCost, log: args.log }
      );
      return;
    }
    const { args } = completion;
    recorder.scheduleRecordConsumption(
      {
        apiKeyId: args.apiKeyId,
        connectionId: args.connectionId,
        provider: args.provider ?? "unknown",
        model: args.model ?? undefined,
        cost: recorder.buildConsumptionCost(args.usage, args.estimatedCost),
      },
      args.log
    );
  } catch {
    // Accounting failures must never fail a completed chat response.
  }
}
