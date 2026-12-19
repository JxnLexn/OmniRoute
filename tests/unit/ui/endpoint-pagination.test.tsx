// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import EndpointPagination from "@/app/(dashboard)/dashboard/endpoint/components/EndpointPagination";

afterEach(cleanup);

function setup(offset: number, total: number) {
  const setOffset = vi.fn();
  render(
    <EndpointPagination
      offset={offset}
      total={total}
      pageSize={20}
      setOffset={setOffset}
      previousLabel="Back"
      nextLabel="More"
      className="flex"
    />
  );
  const previous = screen.getByRole<HTMLButtonElement>("button", { name: "Back" });
  const next = screen.getByRole<HTMLButtonElement>("button", { name: "More" });
  return { setOffset, previous, next };
}

it("disables both buttons for an empty list", () => {
  const { previous, next } = setup(0, 0);
  expect(previous.disabled).toBe(true);
  expect(next.disabled).toBe(true);
});

it("allows a partial last page and applies updates to the latest offset", () => {
  const { previous, next, setOffset } = setup(20, 41);
  fireEvent.click(next);
  fireEvent.click(previous);
  const [[forward], [back]] = setOffset.mock.calls;
  expect(forward(20)).toBe(40);
  expect(forward(40)).toBe(40);
  expect(back(20)).toBe(0);
  expect(back(0)).toBe(0);
});

it("stops at an exact page boundary", () => {
  const { previous, next } = setup(20, 40);
  expect(next.disabled).toBe(true);
  expect(previous.disabled).toBe(false);
});
