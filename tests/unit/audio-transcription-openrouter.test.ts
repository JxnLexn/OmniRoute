import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

const { handleAudioTranscription } = await import("../../open-sse/handlers/audioTranscription.ts");

// Keep extra keys so the test can detect leaked multipart field names.
const transcriptionBody = z.looseObject({
  model: z.string(),
  input_audio: z.object({ format: z.string(), data: z.string() }),
  language: z.string().optional(),
  temperature: z.number().optional(),
  timestamp_granularities: z.array(z.string()).optional(),
});

function captureRequest(reply: string) {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  globalThis.fetch = async (url: unknown, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedInit = init;
    return Response.json({ text: reply });
  };
  return () => {
    assert.ok(typeof capturedInit?.body === "string", "expected a JSON transcription request");
    return {
      url: capturedUrl,
      headers: new Headers(capturedInit.headers),
      body: transcriptionBody.parse(JSON.parse(capturedInit.body)),
    };
  };
}

function buildFile(contents: number[], name: string, type: string) {
  return new File([Buffer.from(contents)], name, { type });
}

const OPENROUTER_TRANSCRIPTION_MODELS = [
  "deepgram/nova-3",
  "microsoft/mai-transcribe-1.5",
  "nvidia/parakeet-tdt-0.6b-v3",
  "mistralai/voxtral-mini-transcribe",
  "qwen/qwen3-asr-flash-2026-02-10",
  "google/chirp-3",
  "openai/gpt-4o-mini-transcribe",
  "openai/whisper-large-v3",
  "openai/whisper-large-v3-turbo",
  "openai/whisper-1",
  "openai/gpt-4o-transcribe",
];

test("OpenRouter transcription registry accepts every supported nested model id", async () => {
  const { parseTranscriptionModel } = await import("../../open-sse/config/audioRegistry.ts");
  for (const model of OPENROUTER_TRANSCRIPTION_MODELS) {
    assert.deepEqual(parseTranscriptionModel(`openrouter/${model}`), {
      provider: "openrouter",
      model,
    });
  }
});

test("OpenRouter transcription converts multipart audio to dedicated STT input_audio", async () => {
  const originalFetch = globalThis.fetch;
  const readRequest = captureRequest("hello from MAI");

  try {
    const form = new FormData();
    form.set("file", buildFile([1, 2, 3], "sample.flac", "audio/flac"));
    form.set("model", "openrouter/microsoft/mai-transcribe-1.5");
    form.set("language", "pt");

    const response = await handleAudioTranscription({
      formData: form,
      credentials: { apiKey: "or-test-key" },
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { text: "hello from MAI" });
    const { url, headers, body } = readRequest();
    assert.equal(url, "https://openrouter.ai/api/v1/audio/transcriptions");
    assert.equal(headers.get("Authorization"), "Bearer or-test-key");
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.equal(body.model, "microsoft/mai-transcribe-1.5");
    assert.equal(body.input_audio.format, "flac");
    assert.equal(body.input_audio.data, "AQID");
    assert.equal(body.language, "pt");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenRouter transcription sends a string temperature as a JSON number", async () => {
  const originalFetch = globalThis.fetch;
  const readRequest = captureRequest("ok");

  try {
    const form = new FormData();
    form.set("file", buildFile([1, 2, 3], "sample.flac", "audio/flac"));
    form.set("model", "openrouter/microsoft/mai-transcribe-1.5");
    form.set("temperature", "0.2");

    const response = await handleAudioTranscription({
      formData: form,
      credentials: { apiKey: "or-test-key" },
    });

    assert.equal(response.status, 200);
    const { body } = readRequest();
    assert.strictEqual(body.temperature, 0.2);
    assert.strictEqual(typeof body.temperature, "number");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenRouter transcription forwards timestamp_granularities[] as a JSON array", async () => {
  const originalFetch = globalThis.fetch;
  const readRequest = captureRequest("ok");

  try {
    const form = new FormData();
    form.set("file", buildFile([1, 2, 3], "sample.flac", "audio/flac"));
    form.set("model", "openrouter/microsoft/mai-transcribe-1.5");
    form.append("timestamp_granularities[]", "word");
    form.append("timestamp_granularities[]", "segment");

    const response = await handleAudioTranscription({
      formData: form,
      credentials: { apiKey: "or-test-key" },
    });

    assert.equal(response.status, 200);
    const { body } = readRequest();
    assert.ok(Array.isArray(body.timestamp_granularities));
    assert.deepEqual(body.timestamp_granularities, ["word", "segment"]);
    // The bracketed multipart field name must not leak into the JSON payload.
    assert.equal(body["timestamp_granularities[]"], undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenRouter transcription strips codec params from the MIME type when resolving format", async () => {
  const originalFetch = globalThis.fetch;
  const readRequest = captureRequest("ok");

  try {
    const form = new FormData();
    // Browser-recorded blob: MIME carries codec params and the filename has no
    // recognisable extension, so resolution must fall through to the base MIME.
    form.set("file", buildFile([1, 2, 3], "recording", "audio/webm;codecs=opus"));
    form.set("model", "openrouter/microsoft/mai-transcribe-1.5");

    const response = await handleAudioTranscription({
      formData: form,
      credentials: { apiKey: "or-test-key" },
    });

    assert.equal(response.status, 200);
    const { body } = readRequest();
    assert.equal(body.input_audio.format, "webm");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenRouter transcription routes a fully-qualified openrouter/<provider>/<model> id", async () => {
  // The SttExampleCard qualifies bare ids to `openrouter/<provider>/<model>`
  // before submitting. Confirm the handler resolves that shape to the
  // OpenRouter STT endpoint with the nested model id preserved.
  const originalFetch = globalThis.fetch;
  const readRequest = captureRequest("routed");

  try {
    const form = new FormData();
    form.set("file", buildFile([1, 2, 3], "sample.flac", "audio/flac"));
    form.set("model", "openrouter/deepgram/nova-3");

    const response = await handleAudioTranscription({
      formData: form,
      credentials: { apiKey: "or-test-key" },
    });

    assert.equal(response.status, 200);
    const { url, headers, body } = readRequest();
    assert.equal(url, "https://openrouter.ai/api/v1/audio/transcriptions");
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.equal(body.model, "deepgram/nova-3");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
