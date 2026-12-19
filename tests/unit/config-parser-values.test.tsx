// @vitest-environment node
import { expect, it, vi } from "vitest";
import {
  parseJsonObject,
  parseJsoncObject,
  parseYamlObject,
} from "@/app/api/cli-tools/_lib/readExistingConfig";

vi.mock(
  "@omniroute/open-sse/utils/error",
  () => import("@omniroute/open-sse/utils/errorSanitization")
);

it.each([
  ["JSON", parseJsonObject, '{"nested":{"enabled":false},"items":[0,null]}'],
  ["JSONC", parseJsoncObject, '{"nested":{"enabled":false,},"items":[0,null,],}'],
  ["YAML", parseYamlObject, "nested:\n  enabled: false\nitems: [0, null]"],
] as const)("%s preserves nested values but rejects top-level arrays", (_, parse, raw) => {
  expect(parse(raw)).toEqual({ nested: { enabled: false }, items: [0, null] });
  expect(() => parse("[1,2]")).toThrow(TypeError);
});

it("distinguishes empty YAML documents from invalid top-level scalars", () => {
  expect(parseYamlObject("# comment only\n")).toEqual({});
  expect(parseYamlObject("null")).toEqual({});
  expect(() => parseYamlObject("false")).toThrow(TypeError);
});
