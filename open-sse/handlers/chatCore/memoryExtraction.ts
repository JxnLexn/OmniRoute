import { sanitizePII } from "@/lib/piiSanitizer";
import { isClaudeCodeClassifierRequest } from "./claudeClassifierCompat.ts";
import { isNoMemoryRequested } from "./headers.ts";
import { capMemoryExtractionText } from "./logTruncation.ts";

export function extractMemoryTextFromResponse(
  response: Record<string, unknown> | null | undefined
): string {
  if (!response || typeof response !== "object") return "";

  const openAIText = response?.choices?.[0]?.message?.content;
  if (typeof openAIText === "string") {
    return capMemoryExtractionText(openAIText.trim());
  }

  if (Array.isArray(response?.content)) {
    const contentText = response.content
      .filter(
        (part: Record<string, unknown>) => part?.type === "text" && typeof part?.text === "string"
      )
      .map((part: Record<string, unknown>) => String(part.text).trim())
      .filter(Boolean)
      .join("\n");
    if (contentText) return capMemoryExtractionText(contentText);
  }

  if (typeof response?.output_text === "string") {
    return capMemoryExtractionText(response.output_text.trim());
  }

  return "";
}

function memoryContentText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .map((part: Record<string, unknown>) =>
      typeof part?.text === "string" ? part.text.trim() : ""
    )
    .filter(Boolean)
    .join("\n")
    .trim();
}

function inputMessageText(item: Record<string, unknown>): string {
  const role = typeof item?.role === "string" ? item.role.trim().toLowerCase() : "";
  const itemType = typeof item?.type === "string" ? item.type.trim().toLowerCase() : "";
  if (role && role !== "user") return "";
  if (itemType && itemType !== "message") return "";
  return memoryContentText(item?.content);
}

function latestMemoryText(
  items: unknown,
  readText: (item: Record<string, unknown>) => string
): string {
  if (!Array.isArray(items)) return "";
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const text = readText(items[i]);
    if (text) return text;
  }
  return "";
}

export function extractMemoryTextFromRequestBody(
  body: Record<string, unknown> | null | undefined
): string {
  if (!body || typeof body !== "object") return "";

  const message = latestMemoryText(body.messages, (item) =>
    item?.role === "user" ? memoryContentText(item.content) : ""
  );
  if (message) return capMemoryExtractionText(message);

  const text = latestMemoryText(body.input, inputMessageText);
  return text ? capMemoryExtractionText(text) : "";
}

export function resolveMemoryOwnerId(apiKeyInfo: Record<string, unknown> | null): string | null {
  const rawId = apiKeyInfo?.id;
  if (typeof rawId === "string" && rawId.trim().length > 0) {
    return rawId;
  }
  return null;
}

/**
 * Memory owner for this request, or null when it must not touch Memory at all. A null
 * owner disables injection and extraction. Covers the `x-omniroute-no-memory` opt-out and
 * Claude Code's internal security-classifier turns: those are not user conversation, so
 * their output format must not become a stored fact replayed into every later request.
 */
export function resolveRequestMemoryOwnerId(input: {
  apiKeyInfo: Record<string, unknown> | null;
  headers: Record<string, unknown> | Headers | null | undefined;
  sourceFormat: string;
  body: Record<string, unknown> | null | undefined;
}): string | null {
  const { apiKeyInfo, headers, sourceFormat, body } = input;
  if (isNoMemoryRequested(headers) || isClaudeCodeClassifierRequest(sourceFormat, body)) {
    return null;
  }
  return resolveMemoryOwnerId(apiKeyInfo);
}

/**
 * Pure decision for whether durable Memory should be extracted from this
 * request at all (#12150 P1b, surface 3). Wraps chatCore.ts's original inline
 * `memoryOwnerId && memorySettings?.enabled && memorySettings.maxTokens > 0`
 * check (unchanged) plus one new condition: a video-bridge-observed request
 * must never populate durable Memory — not from its request-derived text (a
 * flattened transcript description, not user-authored conversation) and, per
 * fix round 1 (adversarial review), not from its response-derived text
 * either, since the model's own reply also received the full transcript and
 * can echo it back. `videoBridgeObserved` is optional and defaults to falsy,
 * so every existing non-video caller (which never passes it) keeps today's
 * exact behavior. See `runMemoryExtractionGate` below for the call-site
 * wiring that applies this decision to both extraction sources at once.
 */
export function shouldExtractMemory(input: {
  enabled: boolean | null | undefined;
  maxTokens: number | null | undefined;
  memoryOwnerId: string | null | undefined;
  videoBridgeObserved?: boolean | null;
}): boolean {
  const { enabled, maxTokens, memoryOwnerId, videoBridgeObserved } = input;
  if (!memoryOwnerId) return false;
  if (!enabled) return false;
  if (!(typeof maxTokens === "number" && maxTokens > 0)) return false;
  if (videoBridgeObserved) return false;
  return true;
}

/**
 * Runs the full request+response Memory-extraction gate shared by
 * chatCore.ts's non-streaming and streaming completion paths (#12150 P1b fix
 * round 1). Extracted so this wiring — not just the pure `shouldExtractMemory`
 * decision — is unit-testable against the REAL
 * `extractMemoryTextFromRequestBody`/`extractMemoryTextFromResponse`, rather
 * than a test file hand-mirroring the call sites' shape.
 *
 * `extractFacts` is injected (not imported directly) purely for testability —
 * production callers pass the real `@/lib/memory/extraction` one. When
 * `shouldExtractMemory` says no (memory disabled/unconfigured, OR a
 * video-bridge-observed request), this is a complete no-op: neither the
 * request- nor the response-derived text is extracted, so an observed
 * request populates NO durable memory from either source.
 */
export function runMemoryExtractionGate(input: {
  memoryOwnerId: string | null | undefined;
  memorySettings: { enabled?: boolean | null; maxTokens?: number | null } | null | undefined;
  videoBridgeObserved: boolean;
  /** Reversible PII vault minted tokens for this request: they would be stored dead. */
  piiTokensMinted?: boolean;
  pipelineSessionId: string;
  requestBody: Record<string, unknown> | null | undefined;
  responseBody: Record<string, unknown> | null | undefined;
  extractFacts: (text: string, memoryOwnerId: string, sessionId: string) => void;
  log?: { debug?: (tag: string, message: string) => void } | null;
}): void {
  const {
    memoryOwnerId,
    memorySettings,
    videoBridgeObserved,
    piiTokensMinted,
    pipelineSessionId,
    requestBody,
    responseBody,
    extractFacts,
    log,
  } = input;
  if (!memoryOwnerId || piiTokensMinted) return;

  const allowed = shouldExtractMemory({
    enabled: memorySettings?.enabled,
    maxTokens: memorySettings?.maxTokens,
    memoryOwnerId,
    videoBridgeObserved,
  });
  if (!allowed) {
    // Only worth a log line for the video-bridge case — memory being
    // disabled/unconfigured entirely is the normal, silent, non-video path.
    if (videoBridgeObserved && memorySettings?.enabled) {
      log?.debug?.(
        "MEMORY",
        "Skipping request+response memory extraction: video-bridge transcript observed"
      );
    }
    return;
  }

  const requestMemoryText = extractMemoryTextFromRequestBody(requestBody ?? null);
  if (requestMemoryText) {
    extractFacts(requestMemoryText, memoryOwnerId, pipelineSessionId);
  }

  // Both callers pass the response from before PII response sanitization (non-streaming:
  // ahead of the post-call guardrails; streaming: upstream of the PII SSE transform), so
  // apply the same sanitizer here. It is a no-op while PII_RESPONSE_SANITIZATION is off,
  // and it works on the extracted text so the caller's response object stays untouched.
  const responseMemoryText = sanitizePII(extractMemoryTextFromResponse(responseBody ?? null)).text;
  if (responseMemoryText) {
    extractFacts(responseMemoryText, memoryOwnerId, pipelineSessionId);
  }
}
