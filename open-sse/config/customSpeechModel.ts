export const SPEECH_ENDPOINT = "audio-speech";

function isEndpointList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

export function isCustomSpeechModel(value: unknown): value is { id: string; name?: unknown } {
  if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
  if (!("id" in value) || typeof value.id !== "string" || value.id.trim() === "") return false;
  if (!("apiFormat" in value) || value.apiFormat !== SPEECH_ENDPOINT) return false;
  if (!("supportedEndpoints" in value)) return false;

  const endpoints = value.supportedEndpoints;
  return isEndpointList(endpoints) && endpoints.length === 1 && endpoints[0] === SPEECH_ENDPOINT;
}
