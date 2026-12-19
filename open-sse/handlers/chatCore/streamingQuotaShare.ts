import {
  hasQuotaShareIds,
  recordQuotaShareCompletion,
  type StreamingQuotaShareArgs,
} from "./quotaShareConsumption.ts";

/** onStreamComplete is synchronous. Capture attribution before loading the recorder. */
export function scheduleStreamingQuotaShareConsumption(args: StreamingQuotaShareArgs): void {
  if (!hasQuotaShareIds(args)) return;
  if (args.streamStatus !== 200 && !args.billFailedUsage) return;

  void recordQuotaShareCompletion({
    kind: "stream",
    args,
    ids: { apiKeyId: args.apiKeyId, connectionId: args.connectionId },
  });
}
