import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "omniroute-elevenlabs-music-"));
process.env.DATA_DIR = dataDir;
process.env.API_KEY_SECRET = process.env.API_KEY_SECRET || "elevenlabs-music-test-secret";
const core = await import("../../src/lib/db/core.ts");
const { handleMusicGeneration } = await import("../../open-sse/handlers/musicGeneration.ts");
const { getAllMusicModels, parseMusicModel } =
  await import("../../open-sse/config/musicRegistry.ts");
const providersDb = await import("../../src/lib/db/providers.ts");
const apiKeysDb = await import("../../src/lib/db/apiKeys.ts");
const combosDb = await import("../../src/lib/db/combos.ts");
const musicRoute = await import("../../src/app/api/v1/music/generations/route.ts");
const nativeMusicRoute = await import("../../src/app/api/v1/music/route.ts");
const nativeSoundRoute = await import("../../src/app/api/v1/sound-generation/route.ts");
const originalFetch = globalThis.fetch;
const credentials = { apiKey: "stored-elevenlabs-test-key" };
const generate = (body: Record<string, unknown>, connection = credentials) =>
  handleMusicGeneration({
    body: { model: "elevenlabs/music_v1", prompt: "Calm piano", ...body },
    credentials: connection,
    log: null,
  });

const musicFailure = z.object({
  success: z.literal(false),
  status: z.number().int(),
  error: z.string(),
});

const audioResult = z.object({
  data: z.array(z.object({ b64_json: z.string(), format: z.string() })).min(1),
});

function readAudioRequest(init?: RequestInit) {
  const body = init?.body;
  assert.ok(typeof body === "string", "Expected a JSON audio request");
  const payload: unknown = JSON.parse(body);
  return z.looseObject({ model_id: z.string() }).parse(payload);
}

async function postMusic(request: Request) {
  const response: unknown = await musicRoute.POST(request, {});
  assert.ok(response instanceof Response);
  return response;
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});
test.after(() => {
  core.resetDbInstance();
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test("ElevenLabs music models are registered and parse into the music handler", () => {
  for (const model of ["music_v1", "music_v2", "music_v2_5"]) {
    assert.equal(parseMusicModel(`elevenlabs/${model}`).provider, "elevenlabs");
    assert.ok(getAllMusicModels().some((entry) => entry.id === `elevenlabs/${model}`));
  }
});

test("unified ElevenLabs music maps seconds, instrumental flag and binary audio", async () => {
  const audio = Uint8Array.from([0, 255, 128, 1]);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), "https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128");
    assert.equal(init?.method, "POST");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("xi-api-key"), credentials.apiKey);
    assert.equal(headers.has("authorization"), false);
    assert.deepEqual(readAudioRequest(init), {
      model_id: "music_v1",
      prompt: "Calm piano",
      music_length_ms: 3000,
      force_instrumental: true,
      sign_with_c2pa: true,
    });
    return new Response(audio, { headers: { "content-type": "audio/mpeg" } });
  };
  const result = await generate({ duration: 3, instrumental: true, sign_with_c2pa: true });
  assert.equal(result.success, true);
  const [track] = audioResult.parse(result.data).data;
  assert.equal(track.b64_json, Buffer.from(audio).toString("base64"));
  assert.equal(track.format, "mp3");
  assert.equal(typeof result.data.created, "number");
});

test("native millisecond duration wins over the unified seconds alias", async () => {
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(new URL(String(input)).searchParams.get("output_format"), "wav_44100");
    const body = readAudioRequest(init);
    assert.equal(body.model_id, "music_v2_5");
    assert.equal(body.music_length_ms, 5000);
    assert.equal(body.force_instrumental, false);
    return new Response("RIFF", { headers: { "content-type": "audio/wav" } });
  };
  const result = await generate({
    model: "elevenlabs/music_v2_5",
    duration: 3,
    music_length_ms: 5000,
    force_instrumental: false,
    instrumental: true,
    output_format: "wav_44100",
  });
  assert.equal(result.success, true);
  assert.equal(audioResult.parse(result.data).data[0].format, "wav");
});

test("upstream paid-plan and quota statuses survive unified music normalization", async () => {
  for (const status of [402, 429]) {
    globalThis.fetch = async () =>
      Response.json(
        { detail: { status: "paid_plan_required", message: "A paid plan is required" } },
        { status }
      );
    const result = musicFailure.parse(await generate({}));
    assert.equal(result.status, status);
    assert.equal(result.error, "A paid plan is required");
  }
});

test("unified music rejects invalid requests before fetching", async () => {
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    return new Response();
  };
  for (const body of [
    { duration: 2 },
    { stream: true },
    { output_format: 123 },
    { prompt: "" },
    { prompt: "piano", composition_plan: {} },
  ]) {
    const result = musicFailure.parse(await generate(body));
    assert.equal(result.status, 400);
  }
  assert.equal(musicFailure.parse(await generate({}, { apiKey: "" })).status, 401);
  assert.equal(fetched, false);
});

test("empty, non-audio and transport failures return 502", async () => {
  for (const upstream of [
    () => new Response(null, { headers: { "content-type": "audio/mpeg" } }),
    () => Response.json({ detail: "bad" }),
    () => {
      throw new Error("connection failed");
    },
  ]) {
    globalThis.fetch = async () => upstream();
    const result = musicFailure.parse(await generate({}));
    assert.equal(result.status, 502);
  }
});

test("unified music route discovers ElevenLabs and generates with the scoped stored connection", async () => {
  const connection = await providersDb.createProviderConnection({
    provider: "elevenlabs",
    authType: "apikey",
    name: "ElevenLabs music test",
    apiKey: credentials.apiKey,
    isActive: true,
    testStatus: "active",
    providerSpecificData: {},
  });
  assert.ok(connection, "Expected the test provider connection to be created");
  const key = await apiKeysDb.createApiKey("music client", "music-test-machine", [], {
    allowedConnections: [String(connection.id)],
  });
  const headers = { Authorization: `Bearer ${key.key}`, "Content-Type": "application/json" };
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get("xi-api-key"), credentials.apiKey);
    return new Response("ID3music", { headers: { "content-type": "audio/mpeg" } });
  };
  const response = await postMusic(
    new Request("http://localhost/v1/music/generations", {
      method: "POST",
      headers,
      body: JSON.stringify({ model: "elevenlabs/music_v1", prompt: "Calm piano", duration: 3 }),
    })
  );
  assert.equal(response.status, 200);
  assert.equal(
    audioResult.parse(await response.json()).data[0].b64_json,
    Buffer.from("ID3music").toString("base64")
  );

  const catalogResponse = await musicRoute.GET(
    new Request("http://localhost/v1/music/generations", { headers })
  );
  assert.equal(catalogResponse.status, 200);
  const catalog = z
    .object({ data: z.array(z.object({ id: z.string() })) })
    .parse(await catalogResponse.json());
  for (const model of ["music_v1", "music_v2", "music_v2_5"]) {
    assert.ok(catalog.data.some((entry) => entry.id === `elevenlabs/${model}`));
  }
});

test("unified music route applies an endpoint-specific round-robin combo", async () => {
  const connection = await providersDb.createProviderConnection({
    provider: "elevenlabs",
    authType: "apikey",
    name: "ElevenLabs combo test",
    apiKey: credentials.apiKey,
    isActive: true,
    testStatus: "active",
    providerSpecificData: {},
  });
  assert.ok(connection, "Expected the test provider connection to be created");
  await combosDb.createCombo({
    name: "music-round-robin",
    strategy: "priority",
    models: ["openai/gpt-4o"],
    routes: {
      music: {
        strategy: "round-robin",
        models: ["elevenlabs/music_v1", "elevenlabs/music_v2"],
        // Without this the default stickyRoundRobinLimit (3) batches requests on one target.
        config: { stickyRoundRobinLimit: 1 },
      },
    },
  });
  const key = await apiKeysDb.createApiKey("music combo client", "music-combo-machine", [], {
    allowedConnections: [String(connection.id)],
  });
  const seen: string[] = [];
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(readAudioRequest(init).model_id);
    return new Response("ID3music", { headers: { "content-type": "audio/mpeg" } });
  };

  for (let requestIndex = 0; requestIndex < 2; requestIndex += 1) {
    const response = await postMusic(
      new Request("http://localhost/v1/music/generations", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "music-round-robin",
          prompt: "Calm piano",
          duration: 3,
        }),
      })
    );
    assert.equal(response.status, 200, await response.clone().text());
  }
  assert.deepEqual(seen, ["music_v1", "music_v2"]);
});

test("native music endpoint preserves binary output when model_id names a combo", async () => {
  const connection = await providersDb.createProviderConnection({
    provider: "elevenlabs",
    authType: "apikey",
    name: "ElevenLabs native combo test",
    apiKey: credentials.apiKey,
    isActive: true,
    testStatus: "active",
    providerSpecificData: {},
  });
  assert.ok(connection, "Expected the test provider connection to be created");
  await combosDb.createCombo({
    name: "native-music-combo",
    strategy: "priority",
    models: ["openai/gpt-4o"],
    routes: {
      music: { strategy: "priority", models: ["elevenlabs/music_v2_5"] },
    },
  });
  const key = await apiKeysDb.createApiKey("native combo client", "native-combo-machine", [], {
    allowedConnections: [String(connection.id)],
  });
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(readAudioRequest(init).model_id, "music_v2_5");
    return new Response("native-audio", { headers: { "content-type": "audio/mpeg" } });
  };
  const response = await nativeMusicRoute.POST(
    new Request("http://localhost/v1/music", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model_id: "native-music-combo", prompt: "Calm piano" }),
    })
  );
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(await response.text(), "native-audio");
});

test("native sound endpoint applies its audio-generation capability route", async () => {
  const connection = await providersDb.createProviderConnection({
    provider: "elevenlabs",
    authType: "apikey",
    name: "ElevenLabs native sound combo test",
    apiKey: credentials.apiKey,
    isActive: true,
    testStatus: "active",
    providerSpecificData: {},
  });
  assert.ok(connection, "Expected the test provider connection to be created");
  await combosDb.createCombo({
    name: "native-sound-combo",
    strategy: "priority",
    models: ["openai/gpt-4o"],
    routes: {
      "audio-generation": {
        strategy: "priority",
        models: ["elevenlabs/eleven_text_to_sound_v2"],
      },
    },
  });
  const key = await apiKeysDb.createApiKey("sound combo client", "sound-combo-machine", [], {
    allowedConnections: [String(connection.id)],
  });
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(readAudioRequest(init).model_id, "eleven_text_to_sound_v2");
    return new Response("native-sound", { headers: { "content-type": "audio/mpeg" } });
  };
  const response = await nativeSoundRoute.POST(
    new Request("http://localhost/v1/sound-generation", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model_id: "native-sound-combo",
        text: "A soft bell",
        duration_seconds: 1,
      }),
    })
  );
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(await response.text(), "native-sound");
});
