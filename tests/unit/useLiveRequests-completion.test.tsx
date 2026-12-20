// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useLiveRequests } from "../../src/hooks/useLiveDashboard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function monitor() {
  let socket: Socket;
  class Socket {
    static OPEN = 1;
    onmessage!: (message: { data: string }) => void;
    constructor() {
      socket = this;
    }
    close() {}
  }
  vi.stubGlobal("WebSocket", Socket);
  const { result } = renderHook(() => useLiveRequests({ wsUrl: "ws://localhost/live-ws" }));
  function send(event: string, id: string, fields: Record<string, unknown> = {}) {
    socket.onmessage({
      data: JSON.stringify({
        type: "event",
        channel: "requests",
        event: "request." + event,
        data: { id, ...fields },
      }),
    });
  }
  return { result, send };
}

it("keeps completion metrics and distinguishes failed events from unsuccessful completions", () => {
  const { result, send } = monitor();
  act(() => {
    for (const id of ["a", "b", "c", "pending"])
      send("started", id, { model: "model", provider: "provider" });
    send("completed", "a", { status: "success", tokensInput: 5, tokensOutput: 6, latencyMs: 32 });
    send("completed", "b", { status: "timeout", tokensOutput: 2, error: "timeout" });
    send("failed", "c", { status: "success", tokensInput: 9, error: "offline", latencyMs: 8 });
    send("failed", "a");
    send("completed", "unknown");
  });
  const { activeRequests, completedRequests } = result.current;
  expect(activeRequests.map((r) => r.id)).toEqual(["pending"]);
  expect(completedRequests.map((r) => r.id)).toEqual(["c", "b", "a"]);
  expect(completedRequests[0]).toMatchObject({
    status: "error",
    error: "offline",
    latencyMs: 8,
    model: "model",
  });
  expect(completedRequests[0]).not.toHaveProperty("tokensInput");
  expect(completedRequests[0]).not.toHaveProperty("tokensOutput");
  expect(completedRequests[1]).toMatchObject({
    status: "error",
    tokensOutput: 2,
    error: "timeout",
  });
  expect(completedRequests[2]).toMatchObject({
    status: "success",
    tokensInput: 5,
    tokensOutput: 6,
    latencyMs: 32,
  });
});

it("caps mixed completion history at the newest 100 requests", () => {
  const { result, send } = monitor();
  act(() => {
    for (let i = 0; i < 101; i++) {
      send("started", String(i));
      send(i % 2 ? "completed" : "failed", String(i));
    }
  });
  expect(result.current.activeCount).toBe(0);
  expect(result.current.completedRequests.map((r) => r.id)).toEqual(
    Array.from({ length: 100 }, (_, i) => String(100 - i))
  );
});
