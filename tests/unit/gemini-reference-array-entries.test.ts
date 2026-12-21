import assert from "node:assert/strict";
import test from "node:test";

import {
  extractGeminiImageResults,
  geminiInlineImagePart,
  geminiReferenceImageError,
  resolveGeminiReferenceParts,
} from "../../open-sse/handlers/imageGeneration/providers/geminiInline.ts";

const png = "data:image/png;base64,YQ==";
const jpeg = "data:image/jpeg;base64,Yg==";
const first = { inlineData: { mimeType: "image/png", data: "YQ==" } };
const second = { inlineData: { mimeType: "image/jpeg", data: "Yg==" } };

test("single reference lookup checks only the first entry of each alias in order", () => {
  assert.deepEqual(
    geminiInlineImagePart({ image_urls: [null, png], imageUrls: [jpeg], images: [png] }),
    second
  );
  assert.deepEqual(geminiInlineImagePart({ image_urls: [png], imageUrls: [jpeg] }), first);
  assert.equal(geminiInlineImagePart({ images: [{}, png] }), null);
  assert.match(
    geminiReferenceImageError({ images: ["https://example.test/image"] }) ?? "",
    /Remote reference/
  );
});

test("multiple references retain order across aliases and deduplicate strings", () => {
  assert.deepEqual(resolveGeminiReferenceParts({ image_urls: [png, jpeg], images: [png] }), {
    parts: [first, second],
  });
});

test("binary references override string aliases and use the fallback MIME when absent", () => {
  assert.deepEqual(
    resolveGeminiReferenceParts({
      referenceImages: [
        { bytes: Buffer.from("a") },
        { bytes: Buffer.from("b"), mime: "image/jpeg" },
      ],
      images: [jpeg],
    }),
    { parts: [first, second] }
  );
});

test("invalid binary entries reject the entire list at their original position", () => {
  for (const bad of [null, 42, {}, { bytes: "bad" }, { bytes: Buffer.alloc(0) }]) {
    assert.deepEqual(
      resolveGeminiReferenceParts({
        referenceImages: [{ bytes: Buffer.from("a") }, bad],
        images: [png],
      }),
      { error: "Invalid reference image 2" }
    );
  }
});

test("image results use the first nonempty text or the original prompt", () => {
  const image = { inlineData: { data: "YQ==" } };
  for (const text of ["revised", "", 42]) {
    const body = { candidates: [{ content: { parts: [{ text: null }, { text }, image] } }] };
    assert.deepEqual(extractGeminiImageResults(body, "original").images, [
      { b64_json: "YQ==", revised_prompt: text === "revised" ? "revised" : "original" },
    ]);
  }
});
