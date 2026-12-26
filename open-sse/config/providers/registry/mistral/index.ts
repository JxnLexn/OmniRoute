import type { RegistryEntry } from "../../shared.ts";
import { createSharedMistralModels } from "./sharedModels.ts";

export const mistralProvider: RegistryEntry = {
  id: "mistral",
  alias: "mistral",
  // Mistral also serves the OpenAI Responses format natively (public preview, stateless:
  // https://docs.mistral.ai/studio/conversations/responses). That endpoint is opt-in per
  // model: `targetFormat` on a row below, or a custom model configured for Responses.
  format: "openai",
  executor: "default",
  baseUrl: "https://api.mistral.ai/v1/chat/completions",
  authType: "apikey",
  authHeader: "bearer",
  toolNameMaxLength: 64,
  defaultContextLength: 262144,
  models: [
    {
      id: "mistral-large-latest",
      name: "Mistral Large 3",
      contextLength: 262144,
      supportsVision: true,
      toolCalling: true,
    },
    {
      id: "mistral-large-4",
      name: "Mistral Large 4",
      contextLength: 1048576,
      supportsVision: true,
      toolCalling: true,
      supportsReasoning: true,
    },
    ...createSharedMistralModels(),
    {
      id: "voxtral-small-latest",
      name: "Voxtral Small",
      contextLength: 32768,
      toolCalling: true,
      supportsAudio: true,
    },
    // Live-tested on /v1/responses: chat and Responses clients, tool calls, replayed history.
    {
      id: "labs-leanstral-1-5-1",
      name: "Leanstral 1.5.1 (Labs)",
      contextLength: 262144,
      toolCalling: true,
      supportsReasoning: true,
      targetFormat: "openai-responses",
    },
  ],
};
