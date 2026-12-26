import { saveCallLog } from "@/lib/usageDb";

export interface VideoCallContext {
  provider: string;
  model: string;
  startTime: number;
}

/** Record elapsed time for one video generation without delaying its result. */
export function logVideoCall(
  { provider, model, startTime }: VideoCallContext,
  status: number,
  extra: { error?: string; responseBody?: { videos_count: number } } = {}
): void {
  saveCallLog({
    method: "POST",
    path: "/v1/videos/generations",
    status,
    model: `${provider}/${model}`,
    provider,
    duration: Date.now() - startTime,
    ...extra,
  }).catch(() => {});
}
