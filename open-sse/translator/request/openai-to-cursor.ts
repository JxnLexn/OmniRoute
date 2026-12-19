/**
 * OpenAI to Cursor Request Translator
 * Converts OpenAI messages to Cursor ask/agent format.
 *
 * Native Cursor Agent sessions answer pending execs with role:tool messages on
 * the live h2 stream. Keep those results structured so the executor can match
 * their tool_call_id; other Cursor-shaped consumers keep the text-block path.
 */
import { register } from "../registry.ts";
import { FORMATS } from "../formats.ts";

type TextPart = { type?: string; text?: string };
type ToolUsePart = { type?: string; id?: string; name?: string; input?: unknown };
type ToolResultPart = { type?: string; tool_use_id?: string; content?: unknown };
type ImagePart = { type?: string; image_url?: string | { url?: string } };

/**
 * Pull the URL string out of an OpenAI `image_url` content part. Accepts both
 * the canonical `{ image_url: { url } }` and the shorthand `{ image_url: "..." }`.
 * Returns "" when no usable url is present.
 */
function extractImageUrl(part: ImagePart): string {
  const iu = part.image_url;
  if (typeof iu === "string") return iu;
  if (iu && typeof iu === "object" && typeof iu.url === "string") return iu.url;
  return "";
}

function normalizeToolCallId(id: unknown): string {
  return typeof id === "string" ? id.split("\n")[0] : "";
}

function extractContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((part): part is TextPart => {
        if (!part || typeof part !== "object") return false;
        const maybe = part as TextPart;
        return maybe.type === "text" && typeof maybe.text === "string";
      })
      .map((part) => part.text as string)
      .join("");
  }
  return "";
}

function sanitizeToolResultText(text: string): string {
  // Strip non-printable control chars that can produce backend request errors.
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildToolResultBlock(toolName: string, toolCallId: string, resultText: string): string {
  const cleanResult = sanitizeToolResultText(resultText || "");
  return [
    "<tool_result>",
    `<tool_name>${escapeXml(toolName || "tool")}</tool_name>`,
    `<tool_call_id>${escapeXml(toolCallId || "")}</tool_call_id>`,
    `<result>${escapeXml(cleanResult)}</result>`,
    "</tool_result>",
  ].join("\n");
}

// A structured tool message carries the first line of its id, so the assistant call it answers
// must carry the same id, or the pair no longer matches.
function withPairedId<T extends { id?: unknown }>(toolCall: T): T {
  return typeof toolCall.id === "string"
    ? { ...toolCall, id: normalizeToolCallId(toolCall.id) }
    : toolCall;
}

type InputMessage = {
  role: string;
  content?: unknown;
  name?: string;
  tool_call_id?: string;
  tool_calls?: Array<{ id?: string; index?: number; function?: { name?: string } }>;
};

type ToolMetadata = Map<string, { name: string }>;

function collectToolMetadata(messages: InputMessage[]): ToolMetadata {
  // Build a map of tool_call_id -> tool name from assistant tool calls.
  const toolCallMetaMap = new Map<string, { name: string }>();
  const rememberToolMeta = (toolCallId: string, toolName: string) => {
    if (!toolCallId) return;
    const name = toolName || "tool";
    toolCallMetaMap.set(toolCallId, { name });
    const normalized = normalizeToolCallId(toolCallId);
    if (normalized && normalized !== toolCallId) {
      toolCallMetaMap.set(normalized, { name });
    }
  };

  for (const msg of messages) {
    if (msg.role !== "assistant") continue;
    if (Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        rememberToolMeta(tc.id || "", tc.function?.name || "tool");
      }
    }
    if (!Array.isArray(msg.content)) continue;
    for (const part of msg.content as ToolUsePart[]) {
      if (part?.type !== "tool_use") continue;
      rememberToolMeta(part.id || "", part.name || "tool");
    }
  }

  return toolCallMetaMap;
}

function convertToolMessage(
  msg: InputMessage,
  metadata: ToolMetadata,
  preserveToolResults: boolean
) {
  const text = extractContent(msg.content);
  const id = msg.tool_call_id || "";
  const pairedId = preserveToolResults ? normalizeToolCallId(id) : "";
  if (pairedId) {
    return { role: "tool", tool_call_id: pairedId, content: sanitizeToolResultText(text) };
  }
  const name = msg.name || metadata.get(id)?.name || "tool";
  return { role: "user", content: buildToolResultBlock(name, id, text) };
}

function formatToolResult(
  block: ToolResultPart,
  metadata: ToolMetadata,
  preserveToolResults: boolean
) {
  const id = block.tool_use_id || "";
  const meta = metadata.get(id) || metadata.get(normalizeToolCallId(id));
  const pairedId = preserveToolResults ? normalizeToolCallId(id) : id;
  return buildToolResultBlock(meta?.name || "tool", pairedId, extractContent(block.content));
}

function convertUserParts(
  blocks: Array<TextPart & ImagePart & ToolResultPart>,
  metadata: ToolMetadata,
  preserveToolResults: boolean
) {
  const parts: string[] = [];
  const images: Array<{ type: "image_url"; image_url: { url: string } }> = [];
  for (const block of blocks) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") {
      parts.push(block.text);
    } else if (block.type === "image_url") {
      const url = extractImageUrl(block);
      if (url) images.push({ type: "image_url", image_url: { url } });
    } else if (block.type === "tool_result") {
      parts.push(formatToolResult(block, metadata, preserveToolResults));
    }
  }
  const text = parts.filter(Boolean).join("\n");
  if (!images.length) return text;
  // Keep the text first for flattenMessages and retain images for extractImageUrls.
  return text ? [{ type: "text", text }, ...images] : images;
}

function assistantToolCalls(msg: InputMessage, preserveToolResults: boolean) {
  if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
    return msg.tool_calls.map((tc) => {
      const { index, ...rest } = tc || {};
      return preserveToolResults ? withPairedId(rest) : rest;
    });
  }
  if (!Array.isArray(msg.content)) return [];
  return (msg.content as ToolUsePart[])
    .filter((b) => b?.type === "tool_use")
    .map((b) => ({
      id: preserveToolResults ? normalizeToolCallId(b.id) : b.id || "",
      type: "function",
      function: {
        name: b.name || "tool",
        arguments: JSON.stringify(b.input || {}),
      },
    }))
    .filter((tc) => tc.id);
}

function convertMessages(messages: InputMessage[], preserveToolResults = false) {
  const result = [];
  const metadata = collectToolMetadata(messages);
  for (const msg of messages) {
    switch (msg.role) {
      case "system":
        result.push({
          role: "user",
          content: `[System Instructions]\n${extractContent(msg.content)}`,
        });
        break;
      case "tool":
        result.push(convertToolMessage(msg, metadata, preserveToolResults));
        break;
      case "user": {
        const content = Array.isArray(msg.content)
          ? convertUserParts(msg.content, metadata, preserveToolResults)
          : extractContent(msg.content);
        if (content) result.push({ role: "user", content });
        break;
      }
      case "assistant": {
        const content = extractContent(msg.content);
        const calls = assistantToolCalls(msg, preserveToolResults);
        if (calls.length) result.push({ role: "assistant", content, tool_calls: calls });
        else if (content) result.push({ role: "assistant", content });
        break;
      }
    }
  }
  return result;
}

/**
 * Transform OpenAI request to Cursor format
 * Returns modified body with converted messages
 */
export function buildCursorRequest(_model, body, _stream, credentials) {
  const preserveToolResults =
    credentials?._provider === "cursor" || credentials?._provider === "cursor-api";
  const messages = convertMessages(body.messages || [], preserveToolResults);

  return {
    ...body,
    messages,
  };
}

register(FORMATS.OPENAI, FORMATS.CURSOR, buildCursorRequest, null);
