// @vitest-environment node
import { expect, it, vi } from "vitest";

import { preserveStoredModalitySets } from "../../../src/lib/db/models/capabilityModalities";
import type { ModelCapabilityEntry } from "../../../src/lib/modelsDevSync/transform";

const get = vi.hoisted(() => vi.fn<(provider: string, model: string) => unknown>());
vi.mock("../../../src/lib/db/core", () => ({
  getDbInstance: () => ({ prepare: () => ({ get }) }),
}));

const model: ModelCapabilityEntry = {
  tool_call: null,
  reasoning: null,
  attachment: null,
  structured_output: null,
  temperature: null,
  modalities_input: '["text","image"]',
  modalities_output: '["text"]',
  knowledge_cutoff: null,
  release_date: null,
  last_updated: null,
  status: null,
  family: "sample",
  open_weights: null,
  limit_context: null,
  limit_input: null,
  limit_output: null,
  interleaved_field: null,
};

it("retains stored formatting and duplicate strings only for equivalent modality sets", () => {
  const stored = '[ "image", "text", "image" ]';
  get.mockReturnValueOnce({ modalities_input: stored, modalities_output: '["audio"]' });
  const result = preserveStoredModalitySets("local", { demo: model });
  expect(get).toHaveBeenCalledWith("local", "demo");
  expect(result.demo).toEqual({ ...model, modalities_input: stored });
  expect(model.modalities_input).toBe('["text","image"]');
});

it("falls back per column when a row is missing or stored JSON is malformed", () => {
  get
    .mockReturnValueOnce(undefined)
    .mockReturnValueOnce({ modalities_input: "{", modalities_output: '[ "text" ]' });
  const result = preserveStoredModalitySets("local", { missing: model, partial: model });
  expect(result.missing).toEqual(model);
  expect(result.partial).toEqual({ ...model, modalities_output: '[ "text" ]' });
});

it("does not compare mixed arrays or non-array JSON as modality sets", () => {
  get.mockReturnValueOnce({ modalities_input: '[1,"text"]', modalities_output: "null" });
  const incoming = { ...model, modalities_input: '["text",1]', modalities_output: " null " };
  expect(preserveStoredModalitySets("local", { demo: incoming }).demo).toEqual(incoming);
});
