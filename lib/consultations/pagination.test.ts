import { describe, expect, it } from "vitest";

import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE,
  pageToOffset,
  parsePageParam,
  totalPages,
} from "@/lib/consultations/pagination";

describe("parsePageParam", () => {
  it.each([
    ["2", 2],
    ["17", 17],
    ["1", 1],
    ["0", 1],
    ["-3", 1],
    ["abc", 1],
    ["2.5", 1],
    ["2e3", 1],
    ["", 1],
    [undefined, 1],
    [" 2", 1],
    ["9".repeat(20), 1],
  ])("parses %j as page %i", (input, expected) => {
    expect(parsePageParam(input)).toBe(expected);
  });

  it("uses the first value when the param is repeated and clamps very large pages", () => {
    expect(parsePageParam(["3", "9"])).toBe(3);
    expect(parsePageParam(String(MAX_PAGE + 500))).toBe(MAX_PAGE);
  });
});

describe("pageToOffset and totalPages", () => {
  it("computes zero-based offsets from a 1-based page", () => {
    expect(pageToOffset(1)).toBe(0);
    expect(pageToOffset(2)).toBe(DEFAULT_PAGE_SIZE);
    expect(pageToOffset(3, 10)).toBe(20);
  });

  it("keeps the largest accepted offset within the API's 100k cap", () => {
    expect(pageToOffset(MAX_PAGE)).toBeLessThanOrEqual(100_000);
  });

  it("computes page counts, with at least one page for empty lists", () => {
    expect(totalPages(0)).toBe(1);
    expect(totalPages(1)).toBe(1);
    expect(totalPages(DEFAULT_PAGE_SIZE)).toBe(1);
    expect(totalPages(DEFAULT_PAGE_SIZE + 1)).toBe(2);
    expect(totalPages(55, 20)).toBe(3);
  });
});
