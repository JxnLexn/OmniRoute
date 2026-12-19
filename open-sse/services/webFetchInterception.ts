/**
 * webFetchInterception.ts — provider-native `web_fetch` tool interception (#7339,
 * Phase 3-4 of #3384). Structural twin of webSearchFallback.ts: pure request-body /
 * tool-array transformation only, no HTTP fetch, no streaming/SSE, no abort-signal
 * handling here. Rewrites a provider-native `web_fetch` tool declaration into a
 * synthetic `omniroute_web_fetch` function tool; the actual `/v1/web/fetch` call
 * happens later, once the model emits that synthetic tool call, through the existing
 * generic tool-call execution path (@/lib/skills/interception::handleToolCallExecution).
 */

import { toRecord } from "./usage/scalars.ts";
import {
  formatFallbackTool,
  formatFallbackChoice,
  preserveCustomTools,
  withoutWebFallback,
} from "./webFallbackTools.ts";

export const OMNIROUTE_WEB_FETCH_FALLBACK_TOOL_NAME = "omniroute_web_fetch";
// "web_fetch" mirrors the Responses-API-style built-in tool type convention already
// used for web_search; "web_fetch_20250910" is Anthropic's dated server-tool type.
const WEB_FETCH_TOOL_TYPES = new Set(["web_fetch", "web_fetch_20250910"]);

type JsonRecord = Record<string, unknown>;
type WebFetchFallbackBody = JsonRecord & {
  tools?: unknown;
  tool_choice?: unknown;
};

export interface WebFetchFallbackPlan {
  enabled: boolean;
  toolName: string | null;
  convertedToolCount: number;
}

function isBuiltInWebFetchTool(tool: unknown): tool is JsonRecord {
  const toolRecord = toRecord(tool);
  const toolType = typeof toolRecord.type === "string" ? toolRecord.type : "";
  return WEB_FETCH_TOOL_TYPES.has(toolType) && !toolRecord.function;
}

function isBuiltInWebFetchToolChoice(toolChoice: unknown, toolNames: Set<string>): boolean {
  const choice = toRecord(toolChoice);
  const toolType = typeof choice.type === "string" ? choice.type : "";
  if (WEB_FETCH_TOOL_TYPES.has(toolType)) return true;
  // Anthropic names server tools via { type: "tool", name: "web_fetch" }.
  // Do not steal an explicit choice of a preserved custom function with that name.
  return (
    !toolNames.has("web_fetch") &&
    (toolType === "tool" || toolType === "function") &&
    (choice.name === "web_fetch" || toRecord(choice.function).name === "web_fetch")
  );
}

function buildFallbackParameters(): JsonRecord {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      url: {
        type: "string",
        description: "The URL to fetch and extract content from.",
      },
      format: {
        type: "string",
        enum: ["markdown", "html", "links", "screenshot"],
        description: "Desired output format. Defaults to markdown.",
      },
      include_metadata: {
        type: "boolean",
        description: "Whether to include page metadata (title, description) in the result.",
      },
    },
    required: ["url"],
  };
}

function buildFallbackTool(format?: string | null): JsonRecord {
  const name = OMNIROUTE_WEB_FETCH_FALLBACK_TOOL_NAME;
  const description = [
    "Fetch and extract the content of a specific URL.",
    "Use this when the user references a URL or asks you to read or summarize a specific page.",
  ].join(" ");
  const parameters = buildFallbackParameters();

  return formatFallbackTool(name, description, parameters, format);
}

export function supportsNativeWebFetchFallbackBypass({
  interceptFetchOverride,
}: {
  provider?: string | null;
  sourceFormat?: string | null;
  targetFormat?: string | null;
  nativeCodexPassthrough: boolean;
  // Per-model rule (#3384/#7339) — resolveInterceptFetch() in src/lib/db/interceptionRules.ts.
  // true = force interception; anything else (false/undefined, i.e. no operator
  // opt-in) = native passthrough. Unlike its interceptSearch sibling — which
  // predates #3384's opt-in rule and mirrors the older native-bypass heuristics
  // by default — web_fetch interception is BRAND NEW behavior (#7339), so it
  // stays strictly opt-in with no heuristic default: a request with no
  // interceptFetch DB row configured is byte-identical to pre-#7339 behavior
  // (the tool array is never touched), per Hard Rule #20's "opt-in, never
  // default-on" precedent and the zero-overhead-when-disabled requirement.
  interceptFetchOverride?: boolean;
}): boolean {
  return interceptFetchOverride !== true;
}

export function prepareWebFetchFallbackBody<T extends WebFetchFallbackBody>(
  body: T,
  options: {
    provider?: string | null;
    sourceFormat?: string | null;
    targetFormat?: string | null;
    nativeCodexPassthrough: boolean;
    interceptFetchOverride?: boolean;
  }
): { body: T; fallback: WebFetchFallbackPlan } {
  const tools = Array.isArray(body.tools) ? body.tools : null;
  if (!tools || tools.length === 0) {
    return withoutWebFallback(body);
  }

  const builtInFetchTools = tools.filter(isBuiltInWebFetchTool);
  if (builtInFetchTools.length === 0) {
    return withoutWebFallback(body);
  }

  if (supportsNativeWebFetchFallbackBypass(options)) {
    return withoutWebFallback(body);
  }

  const { toolNames, preservedTools } = preserveCustomTools(tools, isBuiltInWebFetchTool);

  // chatCore calls this before translateRequest: injected tools must speak the
  // client's format (#18421). Keep the target fallback for callers without source metadata.
  const format = options.sourceFormat ?? options.targetFormat;

  if (!toolNames.has(OMNIROUTE_WEB_FETCH_FALLBACK_TOOL_NAME)) {
    preservedTools.unshift(buildFallbackTool(format));
  }

  const nextBody: T = {
    ...body,
    tools: preservedTools as T["tools"],
  };

  if (isBuiltInWebFetchToolChoice(body.tool_choice, toolNames)) {
    // Match the injected source-format tool so the normal translator can convert both.
    nextBody.tool_choice = formatFallbackChoice(
      OMNIROUTE_WEB_FETCH_FALLBACK_TOOL_NAME,
      format
    ) as T["tool_choice"];
  }

  return {
    body: nextBody,
    fallback: {
      enabled: true,
      toolName: OMNIROUTE_WEB_FETCH_FALLBACK_TOOL_NAME,
      convertedToolCount: builtInFetchTools.length,
    },
  };
}
