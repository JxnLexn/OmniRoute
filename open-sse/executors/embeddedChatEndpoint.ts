/**
 * CLIProxyAPI and Dario can serve either wire format. Match the incoming body
 * so Messages clients receive Anthropic SSE events instead of OpenAI chunks.
 */
export function isAnthropicShape(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  // Strong signal: top-level `system` field is unique to the Anthropic
  // Messages API. OpenAI Chat Completions encodes system as a role:"system"
  // entry inside messages[], not at body level. Accept both string and
  // array-of-content-blocks forms (Anthropic supports both per the docs).
  if (b.system !== undefined) return true;
  // Strong signal: top-level `thinking` field is Anthropic-only. OpenAI
  // uses `reasoning` / `reasoning_effort`. Even adaptive/raw Capy shapes
  // emit thinking, so this catches minimal Capy bodies (string content,
  // no system block) that would otherwise miss the messages[0].content
  // array check below.
  if (b.thinking !== undefined) return true;
  // Strong signal: top-level `metadata.user_id` is the CC wire-image
  // identifier; OpenAI request bodies don't carry it.
  if (
    b.metadata &&
    typeof b.metadata === "object" &&
    (b.metadata as Record<string, unknown>).user_id !== undefined
  )
    return true;
  // Strong signal: messages[0].content is an array of Anthropic content blocks
  const msgs = b.messages;
  if (Array.isArray(msgs) && msgs.length > 0) {
    const first = msgs[0] as Record<string, unknown>;
    if (Array.isArray(first?.content)) return true;
  }
  return false;
}

export function selectEmbeddedChatEndpoint(body: unknown): "/v1/messages" | "/v1/chat/completions" {
  return isAnthropicShape(body) ? "/v1/messages" : "/v1/chat/completions";
}
