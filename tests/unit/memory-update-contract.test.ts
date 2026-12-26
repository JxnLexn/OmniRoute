import assert from "node:assert/strict";
import test from "node:test";

import { MemoryCreateInputSchema, MemoryUpdateInputSchema } from "../../src/lib/memory/schemas.ts";
import { MemoryUpdatePutSchema } from "../../src/shared/schemas/memory.ts";

const updates = [MemoryUpdateInputSchema, MemoryUpdatePutSchema];

test("memory updates keep independent schemas with optional fields and no creation defaults", () => {
  assert.notEqual(MemoryUpdateInputSchema, MemoryUpdatePutSchema);
  assert.notEqual(MemoryUpdateInputSchema.shape.content, MemoryUpdatePutSchema.shape.content);
  for (const schema of updates) {
    for (const partial of [
      {},
      { key: "topic" },
      { content: "revision" },
      { metadata: { tags: ["a"], score: 0 } },
    ]) {
      assert.deepEqual(schema.parse(partial), partial);
    }
    for (const type of ["factual", "episodic", "procedural", "semantic"]) {
      assert.deepEqual(schema.parse({ type }), { type });
    }
  }
  assert.equal(MemoryCreateInputSchema.safeParse({ content: "revision" }).success, false);
});

test("internal and HTTP updates report invalid fields in order and reject extra properties", () => {
  for (const schema of updates) {
    const result = schema.safeParse({
      type: "other",
      key: "",
      content: "",
      metadata: [],
      extra: true,
    });
    if (result.success !== false) assert.fail("Invalid patch accepted");
    assert.deepEqual(
      result.error.issues.map((issue) => issue.path),
      [["type"], ["key"], ["content"], ["metadata"], []]
    );
    assert.equal(result.error.issues.at(-1)?.code, "unrecognized_keys");
  }
});
