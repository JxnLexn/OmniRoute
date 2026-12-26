import { saveCallLog } from "@/lib/usageDb";

type MusicCall = {
  model: string;
  provider: string;
  duration: number;
};

type MusicFailure = MusicCall & {
  status: number;
  error: string;
  requestBody?: unknown;
};

/** Log only the track count on success. A null count omits the response body. */
export function logMusicCall(call: MusicCall | MusicFailure, audioCount: number | null = 1): void {
  saveCallLog({
    method: "POST",
    path: "/v1/music/generations",
    ...("error" in call
      ? call
      : {
          status: 200,
          ...call,
          ...(audioCount === null ? {} : { responseBody: { audio_count: audioCount } }),
        }),
  }).catch(() => {});
}
