import { isMicrosoftDesignerWebRetiredProviderId } from "./designerWebRetirement";
import { isRuntimeRetiredProviderId } from "./providerRetirement";
import { isCommonChatGptWebRetiredProviderId } from "./chatgptWebRetirement";

/** All retired IDs, including legacy aliases, excluded from provider pools and transfers. */
export function isRetiredProviderId(providerId: unknown): boolean {
  return (
    isMicrosoftDesignerWebRetiredProviderId(providerId) ||
    isRuntimeRetiredProviderId(providerId) ||
    isCommonChatGptWebRetiredProviderId(providerId)
  );
}
