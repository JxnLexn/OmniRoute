// Regression test for issue #7388: Responses WebSocket history/usage logging
// was scoped to `ResponsesWsSession.historyLogged` — a single boolean per
// WebSocket CONNECTION — instead of per logical `response.create` turn. When
// a Codex client reuses one WebSocket connection for two sequential turns,
// only the first terminal event (`response.completed`) was persisted to
// `call_logs`; the second turn's usage/history was silently dropped.
//
// This test opens ONE WebSocket connection, sends two `response.create`
// messages sequentially, and has the fake upstream emit two distinct
// `response.completed` events (different `response.id`, different usage).
// EXPECTED (post-fix): two "log" internal requests, one per turn, each
// carrying its own terminal response id and its own request body.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { Duplex } from "node:stream";
import { text } from "node:stream/consumers";
import { z } from "zod";

const { createResponsesWsProxy } = await import("../../scripts/dev/responses-ws-proxy.mjs");

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      assert.ok(address && typeof address === "object");
      resolve(address.port);
    });
  });
}

function close(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function parseMessage(data: string) {
  const value: unknown = JSON.parse(data);
  return z.record(z.string(), z.unknown()).parse(value);
}

const loggedTurn = z.object({
  terminalMessage: z.object({ response: z.object({ id: z.string() }) }),
  clientRequest: z.object({ input: z.array(z.object({ content: z.string() })).min(1) }),
});

function waitFor<T>(
  predicate: () => T | undefined | null | false,
  { timeoutMs = 3000, intervalMs = 10 }: { timeoutMs?: number; intervalMs?: number } = {}
): Promise<T> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      try {
        const value = predicate();
        if (value) {
          clearInterval(timer);
          resolve(value);
          return;
        }
        if (Date.now() - startedAt >= timeoutMs) {
          clearInterval(timer);
          reject(new Error("Timed out waiting for condition"));
        }
      } catch (error: unknown) {
        clearInterval(timer);
        reject(error);
      }
    }, intervalMs);
  });
}

test("#7388: a reused Responses WebSocket connection logs both of two logical turns", async () => {
  const internalRequests: Array<Record<string, unknown>> = [];
  const downstreamMessages: Array<Record<string, unknown>> = [];
  const upstreamSends: Array<Record<string, unknown>> = [];

  const server = http.createServer(async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const url = new URL(req.url || "/", `http://${req.headers.host}`);
    if (url.pathname === "/api/internal/codex-responses-ws") {
      const body = parseMessage((await text(req)) || "{}");
      internalRequests.push(body);

      if (body.action === "authenticate") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, authenticated: true, authType: "api_key" }));
        return;
      }

      if (body.action === "prepare") {
        const prepared = z.record(z.string(), z.unknown()).parse(body.response);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            upstreamUrl: "wss://chatgpt.com/backend-api/codex/responses",
            headers: { Authorization: "Bearer upstream-token" },
            connectionId: "conn_1",
            provider: "codex",
            account: "codex@example.com",
            model: "gpt-5.4-mini",
            response: { ...prepared, model: "gpt-5.4-mini", stream: undefined },
          })
        );
        return;
      }

      if (body.action === "log") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, logged: true }));
        return;
      }
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not_found" }));
  });

  // Fake upstream: reply to whichever turn was just sent with a distinct
  // response.completed event (distinct response.id + usage), matching the
  // issue's minimal reproduction of two sequential turns on one socket.
  let turn = 0;
  const fakeUpstream: {
    send(data: string): void;
    close(): void;
    onmessage: ((event: { data: string }) => void) | null;
    onerror: null;
    onclose: null;
  } = {
    send(data: string) {
      const parsed = parseMessage(data);
      upstreamSends.push(parsed);
      if (parsed.type !== "response.create") return;
      turn += 1;
      const currentTurn = turn;
      setTimeout(() => {
        fakeUpstream.onmessage?.({
          data: JSON.stringify({
            type: "response.completed",
            response: {
              id: `resp_${currentTurn}`,
              model: "gpt-5.4-mini",
              status: "completed",
              usage: {
                input_tokens: 10 * currentTurn,
                output_tokens: 20 * currentTurn,
                total_tokens: 30 * currentTurn,
              },
            },
          }),
        });
      }, 10);
    },
    close() {},
    onmessage: null,
    onerror: null,
    onclose: null,
  };

  const port = await listen(server);
  const options = {
    baseUrl: `http://127.0.0.1:${port}`,
    bridgeSecret: "bridge-secret",
    pingIntervalMs: 1000,
    idleTimeoutMs: 10000,
    wsFactory: async () => fakeUpstream,
  } satisfies Parameters<typeof createResponsesWsProxy>[0] & {
    baseUrl: string;
    bridgeSecret: string;
  };
  const proxy = createResponsesWsProxy(options);

  server.on("upgrade", async (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const handled = await proxy.handleUpgrade(req, socket, head);
    if (!handled && !socket.destroyed) {
      socket.destroy();
    }
  });

  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/responses?api_key=local-token`);
  ws.addEventListener("message", (event: MessageEvent<unknown>) => {
    assert.ok(typeof event.data === "string");
    downstreamMessages.push(parseMessage(event.data));
  });

  try {
    await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));

    // Turn 1 on this single, reused WebSocket connection.
    ws.send(
      JSON.stringify({
        type: "response.create",
        model: "gpt-5.4-mini",
        input: [{ role: "user", content: "Reply with exactly: pong1" }],
        stream: true,
      })
    );

    await waitFor(
      () => downstreamMessages.filter((entry) => entry.type === "response.completed").length === 1
    );

    // Turn 2 on the SAME WebSocket connection (client reuse), per the issue's
    // repro: "Codex clients may reuse one WebSocket connection for multiple
    // logical turns."
    ws.send(
      JSON.stringify({
        type: "response.create",
        model: "gpt-5.4-mini",
        input: [{ role: "user", content: "Reply with exactly: pong2" }],
        stream: true,
      })
    );

    await waitFor(
      () => downstreamMessages.filter((entry) => entry.type === "response.completed").length === 2
    );

    // Both logical turns completed downstream — confirms the repro precondition
    // from the issue ("The WebSocket received two terminal events").
    assert.equal(upstreamSends.filter((entry) => entry.type === "response.create").length, 2);
    assert.equal(
      downstreamMessages.filter((entry) => entry.type === "response.completed").length,
      2
    );

    // Give any async persistHistory() calls a moment to land, then assert on
    // the internal "log" calls actually issued to the bridge.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const logRequests = internalRequests.filter((entry) => entry.action === "log");

    // One call-log row per logical turn (2) — the second turn must not be
    // dropped by a session-level "already logged" guard (#7388).
    assert.equal(
      logRequests.length,
      2,
      `expected 2 call-log entries (one per logical turn), got ${logRequests.length} — ` +
        "second turn's history/usage was dropped by the session-level historyLogged guard (#7388)"
    );

    const turns = logRequests.map((entry) => {
      const { terminalMessage, clientRequest } = loggedTurn.parse(entry);
      return { id: terminalMessage.response.id, content: clientRequest.input[0].content };
    });
    assert.deepEqual(
      turns.sort((a, b) => a.id.localeCompare(b.id)),
      [
        { id: "resp_1", content: "Reply with exactly: pong1" },
        { id: "resp_2", content: "Reply with exactly: pong2" },
      ],
      "each logged response must match its own request"
    );
  } finally {
    ws.close();
    await close(server);
  }
});
