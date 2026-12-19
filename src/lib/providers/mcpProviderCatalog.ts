import { providerLacksModelListing } from "./modelListingCapability.ts";
import { AI_PROVIDERS, NOAUTH_PROVIDERS } from "../../shared/constants/providers.ts";

export function createMcpProviderNormalizer(): (value: string) => string {
  const aliasMap: Record<string, string> = {};

  for (const provider of Object.values(AI_PROVIDERS)) {
    if (!provider?.id) continue;
    aliasMap[provider.id] = provider.id;
    if (typeof provider.alias === "string" && provider.alias.length > 0) {
      aliasMap[provider.alias] = provider.id;
    }
  }

  for (const provider of Object.values(NOAUTH_PROVIDERS)) {
    if (!provider?.id) continue;
    aliasMap[provider.id] = provider.id;
    if ("alias" in provider && typeof provider.alias === "string" && provider.alias.length > 0) {
      aliasMap[provider.alias] = provider.id;
    }
  }

  return (value: string) => aliasMap[value] || value;
}

function providerServiceKinds(providerId: string): string[] {
  const provider = AI_PROVIDERS[providerId];
  return provider && Array.isArray(provider.serviceKinds)
    ? provider.serviceKinds.map((kind: unknown) => String(kind))
    : [];
}

export function providerExposesModelCatalog(providerId: string): boolean {
  return !providerLacksModelListing(providerId, providerServiceKinds(providerId));
}

// Membership is checked after connection discovery, independently of the noAuth flag.
export function isMcpNoAuthProvider(providerId: string): boolean {
  return Object.values(NOAUTH_PROVIDERS).some((provider) => provider.id === providerId);
}
