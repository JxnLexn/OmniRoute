import { gzipSync } from "node:zlib";

import { FETCH_TIMEOUT_MS } from "../../config/constants.ts";
import {
  tlsFetchClaude,
  type TlsFetchOptions,
  type TlsFetchResult,
} from "../../services/claudeTlsClient.ts";
import { readClaudeWebErrorBody } from "./errorBody.ts";
import type { ClaudeWebTransportRequest, ClaudeWebTransportResult } from "./browserTransport.ts";

export interface ClaudeWebDirectDeps {
  tlsFetch(url: string, options: TlsFetchOptions): Promise<TlsFetchResult>;
}

const defaultDeps: ClaudeWebDirectDeps = {
  tlsFetch: tlsFetchClaude,
};

function expectedRequestUrl(request: ClaudeWebTransportRequest): string {
  return (
    "https://claude.ai/api/organizations/" +
    `${encodeURIComponent(request.organizationId)}/chat_conversations/` +
    `${encodeURIComponent(request.conversationId)}/${request.endpointSuffix}`
  );
}

export function isClaudeWebChallenge(result: ClaudeWebTransportResult): boolean {
  if (result.status !== 403) return false;
  if (result.headers.get("cf-mitigated")?.toLowerCase() === "challenge") return true;
  const body = result.bodyText ?? "";
  return (
    /<title>\s*Just a moment/i.test(body) ||
    /<title>\s*Attention Required/i.test(body) ||
    /\b(?:cf-chl|challenge-platform)\b/i.test(body)
  );
}

export async function sendClaudeWebDirect(
  request: ClaudeWebTransportRequest,
  deps: ClaudeWebDirectDeps = defaultDeps
): Promise<ClaudeWebTransportResult> {
  if (request.url !== expectedRequestUrl(request)) {
    throw new Error("Claude Web direct request endpoint does not match prepared state");
  }

  // The web client gzips the completion body and says so in content-encoding.
  const response = await deps.tlsFetch(request.url, {
    method: "POST",
    headers: {
      ...request.headers,
      "content-encoding": "gzip",
      Cookie: request.cookieString,
    },
    body: gzipSync(JSON.stringify(request.payload)),
    timeoutMs: FETCH_TIMEOUT_MS,
    stream: true,
    signal: request.signal,
  });

  if (response.status >= 200 && response.status < 300) {
    return {
      status: response.status,
      headers: response.headers,
      body: response.body,
    };
  }

  const bodyText = await readClaudeWebErrorBody(response.body, response.text);
  return {
    status: response.status,
    headers: response.headers,
    body: bodyText ? new Response(bodyText).body : null,
    bodyText,
  };
}
