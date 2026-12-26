// Return fresh arrays for each model, including models exposed through both providers.
export function claudeFixedSamplingCapabilities() {
  return {
    contextLength: 1000000,
    maxOutputTokens: 128000,
    supportsReasoning: true,
    supportedThinkingEfforts: ["low", "medium", "high", "xhigh", "max"],
    supportsXHighEffort: true,
    supportsVision: true,
    unsupportedParams: ["temperature", "top_p", "top_k"],
  } as const;
}
