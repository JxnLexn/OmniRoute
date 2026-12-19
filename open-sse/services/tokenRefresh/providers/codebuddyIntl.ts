import type { RefreshLogger } from "../shared.ts";
import { refreshRegionalCodebuddyToken } from "./codebuddyShared.ts";

export async function refreshCodebuddyIntlToken(
  refreshToken: string,
  log: RefreshLogger,
  proxyConfig: unknown = null
) {
  return refreshRegionalCodebuddyToken("Intl", refreshToken, log, proxyConfig);
}
