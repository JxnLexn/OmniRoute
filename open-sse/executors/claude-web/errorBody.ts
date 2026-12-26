const MAX_ERROR_BODY_BYTES = 64 * 1024;

export async function readClaudeWebErrorBody(
  body: ReadableStream<Uint8Array> | null,
  fallback: string | null = null
): Promise<string> {
  if (!body) return fallback ?? "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let output = "";
  try {
    while (total < MAX_ERROR_BODY_BYTES) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = MAX_ERROR_BODY_BYTES - total;
      const chunk = value.byteLength > remaining ? value.slice(0, remaining) : value;
      total += chunk.byteLength;
      output += decoder.decode(chunk, { stream: total < MAX_ERROR_BODY_BYTES });
      if (chunk.byteLength < value.byteLength) break;
    }
    output += decoder.decode();
    return output;
  } finally {
    await reader.cancel().catch(() => {
      // Cancellation may race an upstream close after the bounded read.
    });
    try {
      reader.releaseLock();
    } catch {
      // The stream may already have released the reader after cancel().
    }
  }
}
