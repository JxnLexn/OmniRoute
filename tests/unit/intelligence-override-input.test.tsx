// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { DELETE, POST } from "@/app/api/intelligence/overrides/route";
import {
  deleteUserFitnessOverrideEntry,
  setUserFitnessOverrideEntry,
} from "@/lib/db/modelIntelligence";
import { invalidateFitnessCache } from "@omniroute/open-sse/services/autoCombo/taskFitness";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/modelIntelligence", () => ({
  deleteUserFitnessOverrideEntry: vi.fn(() => true),
  setUserFitnessOverrideEntry: vi.fn(),
}));
vi.mock("@omniroute/open-sse/services/autoCombo/taskFitness", () => ({
  invalidateFitnessCache: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const url = "http://localhost/api/intelligence/overrides";

function remove(query: string, body: unknown) {
  return DELETE(new NextRequest(url + query, { method: "DELETE", body: JSON.stringify(body) }));
}

it("prefers a complete query to conflicting body fields", async () => {
  const response = await remove("?model=Query&category=Coding", {
    model: "body",
    category: "review",
  });
  expect(response.status).toBe(200);
  expect(deleteUserFitnessOverrideEntry).toHaveBeenCalledExactlyOnceWith("query", "coding");
});

it("uses both body strings when the query is incomplete", async () => {
  const response = await remove("?model=query", { model: " Body ", category: " Review " });
  expect(response.status).toBe(200);
  expect(deleteUserFitnessOverrideEntry).toHaveBeenCalledExactlyOnceWith("body", "review");
});

it("retains a query value when the corresponding body field is not a string", async () => {
  const response = await remove("?model=query", { model: 42, category: "coding" });
  expect(response.status).toBe(200);
  expect(deleteUserFitnessOverrideEntry).toHaveBeenCalledExactlyOnceWith("query", "coding");
});

it.each([null, 42, { model: "example", category: [] }])(
  "rejects incomplete input %j without deleting",
  async (body) => {
    expect((await remove("", body)).status).toBe(400);
    expect(deleteUserFitnessOverrideEntry).not.toHaveBeenCalled();
    expect(invalidateFitnessCache).not.toHaveBeenCalled();
  }
);

it("leaves the cache intact when storage throws a non-Error value", async () => {
  vi.mocked(setUserFitnessOverrideEntry).mockImplementationOnce(() => {
    throw "storage unavailable";
  });
  const response = await POST(
    new NextRequest(url, {
      method: "POST",
      body: JSON.stringify({ model: "example", category: "coding", score: 0.5 }),
    })
  );
  expect(response.status).toBe(500);
  expect(invalidateFitnessCache).not.toHaveBeenCalled();
});
