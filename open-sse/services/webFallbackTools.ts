import { FORMATS } from "../translator/formats.ts";
import { toRecord } from "./usage/scalars.ts";

export function withoutWebFallback<T>(body: T) {
  return { body, fallback: { enabled: false, toolName: null, convertedToolCount: 0 } };
}

export function preserveCustomTools(tools: unknown[], isBuiltIn: (tool: unknown) => boolean) {
  const toolNames = new Set<string>();
  const preservedTools = tools.filter((tool) => {
    if (isBuiltIn(tool)) return false;
    const toolRecord = toRecord(tool);
    const functionRecord = toRecord(toolRecord.function);
    const name =
      typeof functionRecord.name === "string"
        ? functionRecord.name
        : typeof toolRecord.name === "string"
          ? toolRecord.name
          : "";
    if (name.trim().length > 0) {
      toolNames.add(name.trim());
    }
    return true;
  });

  return { toolNames, preservedTools };
}

// Both declarations and choices must match the source format before translation
// (#2390 Responses, #18421 Claude). Chat Completions nests function metadata.
export function formatFallbackTool(
  name: string,
  description: string,
  parameters: Record<string, unknown>,
  format?: string | null
) {
  if (format === FORMATS.OPENAI_RESPONSES)
    return { type: "function", name, description, parameters };
  if (format === FORMATS.CLAUDE) return { name, description, input_schema: parameters };
  return { type: "function", function: { name, description, parameters } };
}

export function formatFallbackChoice(name: string, format?: string | null) {
  if (format === FORMATS.CLAUDE) return { type: "tool", name };
  if (format === FORMATS.OPENAI_RESPONSES) return { type: "function", name };
  return { type: "function", function: { name } };
}
