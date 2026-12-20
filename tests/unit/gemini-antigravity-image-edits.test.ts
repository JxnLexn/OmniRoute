import test from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "omniroute-gemini-edits-"));

const originalDnsLookup = dns.promises.lookup;
function lookup(hostname: string, options: dns.LookupAllOptions): Promise<dns.LookupAddress[]>;
function lookup(
  hostname: string,
  options?: number | dns.LookupOneOptions
): Promise<dns.LookupAddress>;
function lookup(
  hostname: string,
  options: dns.LookupOptions
): Promise<dns.LookupAddress | dns.LookupAddress[]>;
async function lookup(_hostname: string, options?: number | dns.LookupOptions) {
  const record = { address: "203.0.113.1", family: 4 };
  return typeof options === "object" && options?.all ? [record] : record;
}
dns.promises.lookup = lookup;
process.on("exit", () => {
  dns.promises.lookup = originalDnsLookup;
});

const { handleImageGeneration } = await import("../../open-sse/handlers/imageGeneration.ts");

// A single attached reference prefixes the prompt with the "use every reference" instruction.
const SINGLE_REFERENCE_PREAMBLE =
  "Generate an image as the final response. Use all 1 attached reference image in the result. Do not answer with text only.\n\n";

const editRequest = z.object({
  model: z.string().optional(),
  project: z.string().optional(),
  request: z.object({
    contents: z
      .array(
        z.object({
          parts: z.tuple([
            z.object({ inlineData: z.object({ mimeType: z.string(), data: z.string() }) }),
            z.object({ text: z.string() }),
          ]),
        })
      )
      .min(1),
  }),
});
const successfulEdit = z.object({ success: z.literal(true) });

test("handleImageGeneration forwards inlineData parts for Antigravity Gemini image edits with Buffer", async () => {
  const originalFetch = globalThis.fetch;
  let captured: unknown;

  globalThis.fetch = async (_url: RequestInfo | URL, options: RequestInit = {}) => {
    assert.ok(typeof options.body === "string");
    captured = JSON.parse(options.body);

    return new Response(
      JSON.stringify({
        response: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    thoughtSignature: "signature",
                    inlineData: { mimeType: "image/png", data: "YmFzZTY0LWdlbWluaS1lZGl0" },
                  },
                ],
              },
            },
          ],
          modelVersion: "gemini-3.1-flash-image",
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const imageBuffer = Buffer.from("fake-png-binary-data");
    const result: unknown = await handleImageGeneration({
      body: {
        model: "antigravity/gemini-3.1-flash-image-preview",
        prompt: "add a sunset in the background",
        imageBytes: imageBuffer,
        imageMime: "image/png",
      },
      credentials: { accessToken: "ag-token", projectId: "project-123" },
      log: null,
    });

    successfulEdit.parse(result);
    const body = editRequest.parse(captured);
    assert.equal(body.model, "gemini-3.1-flash-image");
    assert.equal(body.project, "project-123");

    const parts = body.request.contents[0].parts;
    assert.equal(parts[0].inlineData.mimeType, "image/png");
    assert.equal(parts[0].inlineData.data, imageBuffer.toString("base64"));
    assert.equal(parts[1].text, `${SINGLE_REFERENCE_PREAMBLE}add a sunset in the background`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleImageGeneration forwards inlineData parts for Antigravity Gemini image edits with data URI", async () => {
  const originalFetch = globalThis.fetch;
  let captured: unknown;

  globalThis.fetch = async (_url: RequestInfo | URL, options: RequestInit = {}) => {
    assert.ok(typeof options.body === "string");
    captured = JSON.parse(options.body);

    return new Response(
      JSON.stringify({
        response: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: { mimeType: "image/jpeg", data: "YmFzZTY0LWpzb24=" },
                  },
                ],
              },
            },
          ],
          modelVersion: "gemini-3.1-flash-image",
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const dataUri = "data:image/jpeg;base64,dGVzdC1qcGVnLWRhdGE=";
    const result: unknown = await handleImageGeneration({
      body: {
        model: "antigravity/gemini-3.1-flash-image-preview",
        prompt: "remove person from background",
        image_url: dataUri,
      },
      credentials: { accessToken: "ag-token", projectId: "project-123" },
      log: null,
    });

    successfulEdit.parse(result);
    const body = editRequest.parse(captured);
    const parts = body.request.contents[0].parts;
    assert.equal(parts[0].inlineData.mimeType, "image/jpeg");
    assert.equal(parts[0].inlineData.data, "dGVzdC1qcGVnLWRhdGE=");
    assert.equal(parts[1].text, `${SINGLE_REFERENCE_PREAMBLE}remove person from background`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("handleImageGeneration forwards inlineData parts for Antigravity Gemini image edits with body.image", async () => {
  const originalFetch = globalThis.fetch;
  let captured: unknown;

  globalThis.fetch = async (_url: RequestInfo | URL, options: RequestInit = {}) => {
    assert.ok(typeof options.body === "string");
    captured = JSON.parse(options.body);

    return new Response(
      JSON.stringify({
        response: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: { mimeType: "image/jpeg", data: "YmFzZTY0LWpzb24=" },
                  },
                ],
              },
            },
          ],
          modelVersion: "gemini-3.1-flash-image",
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const dataUri = "data:image/jpeg;base64,aW1hZ2UtZmllbGQtZGF0YQ==";
    const result: unknown = await handleImageGeneration({
      body: {
        model: "antigravity/gemini-3.1-flash-image-preview",
        prompt: "change clothing to uniform",
        image: dataUri,
      },
      credentials: { accessToken: "ag-token", projectId: "project-123" },
      log: null,
    });

    successfulEdit.parse(result);
    const body = editRequest.parse(captured);
    const parts = body.request.contents[0].parts;
    assert.equal(parts[0].inlineData.mimeType, "image/jpeg");
    assert.equal(parts[0].inlineData.data, "aW1hZ2UtZmllbGQtZGF0YQ==");
    assert.equal(parts[1].text, `${SINGLE_REFERENCE_PREAMBLE}change clothing to uniform`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
