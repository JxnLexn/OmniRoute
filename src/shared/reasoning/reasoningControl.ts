type JsonRecord = Record<string, unknown>;

export const REASONING_CONTROL_DETECTOR_VERSION = 2;
export const REASONING_CONTROL_DETECTION_SOURCE = "models.data.effective_owned_by";
export const REASONING_CONTROL_MAX_MODELS = 10_000;

export const REASONING_CONTROL_DETECTED_BACKENDS = new Set(["vllm", "sglang", "llamacpp"]);

export type DetectedReasoningControl = {
  mode: "chat-template";
  modelBackends: Record<string, string>;
  source: typeof REASONING_CONTROL_DETECTION_SOURCE;
  detectorVersion: typeof REASONING_CONTROL_DETECTOR_VERSION;
  observedAt: string;
  endpointFingerprint: string;
};

function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isModelBackend(entry: [string, unknown]): entry is [string, string] {
  const [modelId, backend] = entry;
  return (
    modelId.length > 0 &&
    typeof backend === "string" &&
    REASONING_CONTROL_DETECTED_BACKENDS.has(backend)
  );
}

export function normalizeDetectedReasoningControl(
  value: unknown
): DetectedReasoningControl | undefined {
  if (!isJsonRecord(value)) return undefined;
  if (
    value.mode !== "chat-template" ||
    value.source !== REASONING_CONTROL_DETECTION_SOURCE ||
    value.detectorVersion !== REASONING_CONTROL_DETECTOR_VERSION ||
    typeof value.observedAt !== "string" ||
    !value.observedAt ||
    typeof value.endpointFingerprint !== "string" ||
    !value.endpointFingerprint
  ) {
    return undefined;
  }

  const backends = value.modelBackends;
  if (!isJsonRecord(backends)) return undefined;
  const modelBackends = Object.entries(backends);
  if (
    modelBackends.length === 0 ||
    modelBackends.length > REASONING_CONTROL_MAX_MODELS ||
    !modelBackends.every(isModelBackend)
  ) {
    return undefined;
  }

  return {
    mode: "chat-template",
    modelBackends: Object.fromEntries(modelBackends),
    source: REASONING_CONTROL_DETECTION_SOURCE,
    detectorVersion: REASONING_CONTROL_DETECTOR_VERSION,
    observedAt: value.observedAt,
    endpointFingerprint: value.endpointFingerprint,
  };
}
