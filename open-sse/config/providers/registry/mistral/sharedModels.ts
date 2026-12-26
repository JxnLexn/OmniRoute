import type { RegistryModel } from "../../shared.ts";

export function createSharedMistralModels(): RegistryModel[] {
  return [
    {
      id: "mistral-medium-3-5",
      name: "Mistral Medium 3.5",
      contextLength: 262144,
      supportsVision: true,
      toolCalling: true,
      supportsReasoning: true,
    },
    {
      id: "mistral-small-latest",
      name: "Mistral Small 4",
      contextLength: 262144,
      supportsVision: true,
      toolCalling: true,
      supportsReasoning: true,
    },
    {
      id: "codestral-latest",
      name: "Codestral",
      contextLength: 131072,
      toolCalling: true,
    },
    // No static vision flag on these rows: it would beat a synced row's verdict for the id.
    {
      id: "ministral-14b-latest",
      name: "Ministral 3 14B",
      contextLength: 262144,
      toolCalling: true,
    },
    {
      id: "ministral-8b-latest",
      name: "Ministral 3 8B",
      contextLength: 262144,
      toolCalling: true,
    },
    {
      id: "ministral-3b-latest",
      name: "Ministral 3 3B",
      contextLength: 262144,
      toolCalling: true,
    },
  ];
}
