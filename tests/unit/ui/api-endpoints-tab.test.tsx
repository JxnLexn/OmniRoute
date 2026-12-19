// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ApiEndpointsTab from "@/app/(dashboard)/dashboard/endpoint/ApiEndpointsTab";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/app/(dashboard)/dashboard/endpoint/VscodeTokenAliasCard", () => ({
  default: () => null,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const exampleBody = { items: [0, false, null, { name: "sample" }] };
async function sendExample(reply: () => Promise<Response>) {
  const request = vi.fn(async (path: string, _init?: RequestInit) => {
    if (path === "/api/openapi/try") return reply();
    if (path !== "/api/openapi/spec") return Response.json({ keys: [] });
    return Response.json({
      info: { title: "Example", version: "1" },
      servers: [],
      schemas: [],
      tags: [{ name: "Examples" }],
      endpoints: [
        {
          method: "POST",
          path: "/api/example",
          tags: ["Examples"],
          summary: "Example endpoint",
          description: "",
          security: false,
          parameters: [],
          requestBody: true,
          exampleBody,
          responses: ["200"],
        },
      ],
    });
  });
  vi.stubGlobal("fetch", request);
  render(<ApiEndpointsTab />);
  fireEvent.click(await screen.findByText("/api/example"));
  fireEvent.click(screen.getByText("tryIt"));
  fireEvent.click(screen.getByText("sendRequest"));
  const call = request.mock.calls.find(([path]) => path === "/api/openapi/try");
  expect(JSON.parse(String(call?.[1]?.body)).body).toEqual(exampleBody);
}
it("sends a nested example and renders plain text without JSON quotes", async () => {
  await sendExample(async () =>
    Response.json({
      status: 200,
      statusText: "OK",
      headers: {},
      body: "plain result",
      latencyMs: 1,
      contentType: "text/plain",
    })
  );
  expect(await screen.findByText("plain result")).toBeTruthy();
});
it("renders the message from a rejected request even for a plain object", async () => {
  await sendExample(() => Promise.reject({ message: "sample failure" }));
  expect(await screen.findByText(/"error": "sample failure"/)).toBeTruthy();
});
