import { describe, expect, it } from "vitest";

import {
  buildHref,
  consultationRangeLabel,
  excerpt,
  firstParam,
  parseEnumParam,
  parseQueryParam,
  resolveConsultationRange,
  resolveDateWindow,
} from "@/lib/workspace/list";
import { localStartToInstant } from "@/lib/scheduling/zoned";

const TIME_ZONE = "Australia/Melbourne";
const TODAY = "2026-12-20";

function iso(localStart: string): string {
  const result = localStartToInstant(localStart, TIME_ZONE);
  if (!result.ok) throw new Error("Could not resolve test instant");
  return result.iso;
}

describe("workspace query helpers", () => {
  it("reads the first value and normalizes query/search parameters", () => {
    expect(firstParam(["first", "second"])).toBe("first");
    expect(firstParam(undefined)).toBeUndefined();
    expect(parseQueryParam("  scale student  ")).toBe("scale student");
    expect(parseQueryParam("   ")).toBeUndefined();
    expect(parseQueryParam("x".repeat(200), 120)).toHaveLength(120);
    expect(parseEnumParam("history", ["pending", "history"], "pending")).toBe("history");
    expect(parseEnumParam("bogus", ["pending", "history"], "pending")).toBe("pending");
  });

  it("builds canonical workspace URLs without empty values or page 1", () => {
    expect(buildHref("/admin/people", { scope: "staff", page: 1, q: "" })).toBe(
      "/admin/people?scope=staff",
    );
    expect(
      buildHref("/admin/people", {
        q: "Mia Chen",
        scope: "all",
        page: 3,
        person: undefined,
      }),
    ).toBe("/admin/people?q=Mia+Chen&scope=all&page=3");
    expect(buildHref("/admin", {})).toBe("/admin");
  });

  it("resolves inclusive date filters in the organisation timezone", () => {
    const window = resolveDateWindow({
      from: "2026-12-22",
      to: "2026-12-20",
      timeZone: TIME_ZONE,
    });
    expect(window.fromDate).toBe("2026-12-20");
    expect(window.toDate).toBe("2026-12-22");
    expect(window.fromIso).toBe(iso("2026-12-20T00:00"));
    expect(window.toIso).toBe(iso("2026-12-23T00:00"));

    expect(
      resolveDateWindow({ from: "not-a-date", to: undefined, timeZone: TIME_ZONE }),
    ).toEqual({
      fromDate: undefined,
      toDate: undefined,
      fromIso: undefined,
      toIso: undefined,
    });
  });
});

describe("admin consultation date ranges", () => {
  it.each([
    ["today", "2026-12-20", "2026-12-20"],
    ["next7", "2026-12-20", "2026-12-26"],
    ["last7", "2026-12-14", "2026-12-20"],
    ["last30", "2026-11-21", "2026-12-20"],
  ] as const)("resolves %s to inclusive local dates and UTC boundaries", (preset, from, to) => {
    const range = resolveConsultationRange({ preset, today: TODAY, timeZone: TIME_ZONE });
    expect(range.preset).toBe(preset);
    expect(range.fromDate).toBe(from);
    expect(range.toDate).toBe(to);
    expect(range.fromIso).toBe(iso(`${from}T00:00`));
    const nextDay = new Date(`${to}T00:00:00.000Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    expect(range.toIso).toBe(iso(`${nextDay.toISOString().slice(0, 10)}T00:00`));
  });

  it("supports custom ranges, swaps reversed dates and falls back on invalid input", () => {
    const custom = resolveConsultationRange({
      preset: "custom",
      from: "2026-12-24",
      to: "2026-12-22",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    expect(custom.preset).toBe("custom");
    expect(custom.fromDate).toBe("2026-12-22");
    expect(custom.toDate).toBe("2026-12-24");
    expect(custom.fromIso).toBe(iso("2026-12-22T00:00"));
    expect(custom.toIso).toBe(iso("2026-12-25T00:00"));

    const invalid = resolveConsultationRange({
      preset: "custom",
      from: "bad",
      to: "2026-12-24",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    expect(invalid.preset).toBe("today");
    expect(invalid.fromDate).toBe(TODAY);
    expect(invalid.toDate).toBe(TODAY);
  });

  it("keeps all-time ranges unbounded", () => {
    const all = resolveConsultationRange({
      preset: "all",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    expect(all.fromIso).toBeUndefined();
    expect(all.toIso).toBeUndefined();
    expect(consultationRangeLabel(all)).toBe("All time");
    expect(
      consultationRangeLabel({
        preset: "custom",
        fromDate: "2026-12-22",
        toDate: "2026-12-24",
      }),
    ).toBe("22 Dec 2026 – 24 Dec 2026");
  });
});

describe("excerpt", () => {
  it("collapses whitespace and truncates long text with an ellipsis", () => {
    expect(excerpt("  one\n two  ", 20)).toBe("one two");
    expect(excerpt("abcdefghij", 6)).toBe("abcde…");
    expect(excerpt(null)).toBe("");
  });
});
