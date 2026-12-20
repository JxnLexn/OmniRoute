// Auto-extracted from open-sse/handlers/imageGeneration.ts in PR-#4582-batch
// Family: ideogram | Module: ideogram | Lines: 3559-3669 (111 LOC)
// Ref: see open-sse/handlers/imageGeneration.ts top-of-file comment for split rationale

import { saveCallLog } from "../../imageResult.ts";
import { sanitizeErrorMessage } from "../../../utils/error.ts";
import {
  UPSTREAM_MEDIA_LIMITS,
  downloadUpstreamMedia,
  upstreamMediaErrorText,
} from "../../../utils/remoteMediaFetch.ts";

type IdeogramImageRequest = {
  model: string;
  provider: string;
  providerConfig: { baseUrl: string };
  body: Record<string, unknown>;
  credentials?: { apiKey?: string } | null;
  log?: {
    info(category: string, message: string): void;
    error(category: string, message: string): void;
  } | null;
};

type IdeogramImageResult =
  | { success: true; data: { created: number; data: { b64_json: string }[] } }
  | { success: false; status: number; error: string };

export async function handleIdeogramImageGeneration({
  model,
  provider,
  providerConfig,
  body,
  credentials,
  log,
}: IdeogramImageRequest): Promise<IdeogramImageResult> {
  const startTime = Date.now();
  const token = credentials?.apiKey || "";
  const prompt = typeof body.prompt === "string" ? body.prompt : String(body.prompt ?? "");
  if (log) {
    log.info("IMAGE", `${provider}/${model} (ideogram) | prompt: "${prompt.slice(0, 60)}..."`);
  }
  try {
    const res = await fetch(providerConfig.baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Api-Key": token },
      body: JSON.stringify({ prompt, aspect_ratio: "ASPECT_16_9", model: model || "V_3" }),
    });
    if (!res.ok) {
      const errorText = await res.text();
      saveCallLog({
        method: "POST",
        path: "/v1/images/generations",
        status: res.status,
        model: `${provider}/${model}`,
        provider,
        duration: Date.now() - startTime,
        error: errorText.slice(0, 500),
      }).catch(() => {});
      return { success: false, status: res.status, error: errorText };
    }
    const data = await res.json();
    if (data.data && data.data.length > 0) {
      const imgUrl = data.data[0].url;
      let buf: Buffer;
      try {
        ({ buffer: buf } = await downloadUpstreamMedia(imgUrl, UPSTREAM_MEDIA_LIMITS.image));
      } catch (err: unknown) {
        return {
          success: false,
          status: 502,
          error: `Failed to download image: ${sanitizeErrorMessage(upstreamMediaErrorText(err))}`,
        };
      }
      saveCallLog({
        method: "POST",
        path: "/v1/images/generations",
        status: 200,
        model: `${provider}/${model}`,
        provider,
        duration: Date.now() - startTime,
      }).catch(() => {});
      return {
        success: true,
        data: {
          created: Math.floor(Date.now() / 1000),
          data: [{ b64_json: buf.toString("base64") }],
        },
      };
    }
    saveCallLog({
      method: "POST",
      path: "/v1/images/generations",
      status: 502,
      model: `${provider}/${model}`,
      provider,
      duration: Date.now() - startTime,
      error: "No images returned from Ideogram",
    }).catch(() => {});
    return { success: false, status: 502, error: "No images returned from Ideogram" };
  } catch (err: unknown) {
    // Preserve the rejection when the provider throws a nullish value.
    if (err == null) throw new TypeError(`Cannot read properties of ${err} (reading 'message')`);
    const message =
      (typeof err === "object" || typeof err === "function") && "message" in err
        ? err.message
        : undefined;
    if (log) log.error("IMAGE", `${provider} ideogram error: ${message}`);
    saveCallLog({
      method: "POST",
      path: "/v1/images/generations",
      status: 502,
      model: `${provider}/${model}`,
      provider,
      duration: Date.now() - startTime,
      error: message,
    }).catch(() => {});
    return {
      success: false,
      status: 502,
      error: `Image provider error: ${sanitizeErrorMessage(message || err)}`,
    };
  }
}
