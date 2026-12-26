/** Preserve provider-specific fields and literal IDs for passthrough LLM catalogs. */
export function llmApiKeyProvider<const Id extends string, const Fields extends object>(
  id: Id,
  fields: Fields
) {
  return {
    id,
    alias: id,
    serviceKinds: ["llm"] as const,
    passthroughModels: true as const,
    ...fields,
  };
}
