import type { RefreshLogger } from "../shared.ts";
import { refreshRegionalCodebuddyToken } from "./codebuddyShared.ts";

export async function refreshCodebuddyCnToken(
  refreshToken: string,
  log: RefreshLogger,
  proxyConfig: unknown = null
) {
  return refreshRegionalCodebuddyToken("CN", refreshToken, log, proxyConfig);
}
