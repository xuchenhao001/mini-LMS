import { describe, expect, it } from "vitest";

import {
  FEEDBACK_PAGE_SIZE,
  feedbackHref,
} from "@/lib/feedback/links";
import { firstError } from "@/lib/feedback/field-errors";

describe("feedbackHref", () => {
  it("builds the base URL and preserves active filters", () => {
    expect(feedbackHref({ days: 90 })).toBe("/admin/feedback?days=90");
    expect(
      feedbackHref({
        view: "not_solved",
        days: 30,
        tutor: "tutor-123",
      }),
    ).toBe("/admin/feedback?view=not_solved&days=30&tutor=tutor-123");
  });

  it("omits page 1 and encodes pages above 1", () => {
    expect(feedbackHref({ days: 90, page: 1 })).toBe("/admin/feedback?days=90");
    expect(feedbackHref({ days: 90, page: 3 })).toBe(
      "/admin/feedback?days=90&page=3",
    );
    expect(FEEDBACK_PAGE_SIZE).toBe(20);
  });
});

describe("firstError", () => {
  it("returns the first matching field message in key order", () => {
    const errors = {
      note: ["Note is required."],
      reason: ["Reason is required."],
    };
    expect(firstError(errors, ["reason", "note"])).toBe("Reason is required.");
    expect(firstError(errors, ["missing", "note"])).toBe("Note is required.");
  });

  it("returns undefined when no requested key has an error", () => {
    expect(firstError(undefined, ["note"])).toBeUndefined();
    expect(firstError({ note: [] }, ["note"])).toBeUndefined();
    expect(firstError({ note: ["x"] }, [])).toBeUndefined();
  });
});
