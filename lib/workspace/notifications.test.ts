import { describe, expect, it } from "vitest";

import {
  encodeNotificationCursor,
  notificationCursorFilter,
  parseNotificationCursor,
} from "@/lib/workspace/notifications";

const ID = "11111111-1111-4111-8111-111111111111";

describe("notification cursor helpers", () => {
  it("round-trips a database timestamp and id with original precision", () => {
    const cursor = {
      createdAt: "2026-12-20T08:12:28.123456+00:00",
      id: ID,
    };
    const encoded = encodeNotificationCursor(cursor);
    expect(encoded).not.toContain("|");
    expect(parseNotificationCursor(decodeURIComponent(encoded))).toEqual(cursor);
    expect(notificationCursorFilter(cursor)).toBe(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${ID})`,
    );
  });

  it.each([
    [undefined],
    [""],
    ["no-separator"],
    ["|11111111-1111-4111-8111-111111111111"],
    ["2026-12-20T08:12:28Z|not-a-uuid"],
    ["not-a-timestamp|11111111-1111-4111-8111-111111111111"],
    ["2026-12-20T08:12:28Z,id.gt.0|11111111-1111-4111-8111-111111111111"],
    ["2026-12-20T08:12:28+00:00|11111111-1111-4111-8111-111111111111|extra"],
    ["2026-13-40T08:12:28Z|11111111-1111-4111-8111-111111111111"],
  ])("rejects malformed or unsafe cursor %j", (raw) => {
    expect(parseNotificationCursor(raw)).toBeNull();
  });

  it("accepts both Z and offset timestamps with optional fractional seconds", () => {
    expect(
      parseNotificationCursor(`2026-12-20T08:12:28Z|${ID}`),
    ).toEqual({ createdAt: "2026-12-20T08:12:28Z", id: ID });
    expect(
      parseNotificationCursor(`2026-12-20T18:12:28.5+10:00|${ID}`),
    ).toEqual({ createdAt: "2026-12-20T18:12:28.5+10:00", id: ID });
  });
});
