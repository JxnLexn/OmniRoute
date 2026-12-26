export interface ClaudeRecoveryRequest {
  response: Response;
  url: string;
  provider: string;
  body: unknown;
  fetchOptions: RequestInit;
  fetchFn: (url: string, options: RequestInit) => Promise<Response>;
  /** Serializes (and, for Claude Code protocol, signs) the body before retrying. */
  serializeBody: (body: unknown) => string | Promise<string>;
  log?: { info?: (tag: string, message: string) => void } | null;
}
