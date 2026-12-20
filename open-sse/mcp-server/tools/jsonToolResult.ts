export function jsonToolResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function toolErrorResult(safeMessage: string) {
  return { content: [{ type: "text" as const, text: `Error: ${safeMessage}` }], isError: true };
}
