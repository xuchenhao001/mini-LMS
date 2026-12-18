import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  createConsultationSchema,
  DEFAULT_CONSULTATIONS_PAGE_SIZE,
  firstFieldError,
  idParamSchema,
  isFutureInstant,
  isFutureScheduleViolation,
  listConsultationsQuerySchema,
  MAX_CONSULTATIONS_OFFSET,
  MAX_CONSULTATIONS_PAGE_SIZE,
  PAST_SCHEDULE_MESSAGE,
  updateConsultationSchema,
  zodFieldErrors,
} from "@/lib/consultations/validation";

const LOCAL_START = "2030-06-15T09:30";
const TIME_ZONE = "Australia/Melbourne";

describe("createConsultationSchema", () => {
  it("trims text fields and keeps wall-clock start plus IANA timezone", () => {
    const result = createConsultationSchema.safeParse({
      firstName: "  Mia  ",
      lastName: " Chen ",
      reason: "  Maths Methods 1/2 — calculus.  ",
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        firstName: "Mia",
        lastName: "Chen",
        reason: "Maths Methods 1/2 — calculus.",
        localStart: LOCAL_START,
        timeZone: TIME_ZONE,
      });
    }
  });

  it.each([
    ["firstName", "   "],
    ["lastName", ""],
    ["reason", " \n\t "],
  ])("rejects a blank %s with a field-level message", (field, value) => {
    const result = createConsultationSchema.safeParse({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Calculus",
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
      [field]: value,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(zodFieldErrors(result.error)[field]?.[0]).toMatch(/Enter a/);
    }
  });

  it("rejects names and reasons over their maximum lengths", () => {
    const result = createConsultationSchema.safeParse({
      firstName: "a".repeat(81),
      lastName: "b".repeat(81),
      reason: "c".repeat(1001),
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = zodFieldErrors(result.error);
      expect(errors.firstName?.[0]).toContain("80 characters");
      expect(errors.lastName?.[0]).toContain("80 characters");
      expect(errors.reason?.[0]).toContain("1000 characters");
    }
  });

  it.each([
    "2030-06-15T09:30:00.000Z",
    "2030-06-15T09:30:00+10:00",
    "2030-06-15",
    "2030-06-15 09:30",
  ])("rejects non-wall-clock localStart %j", (localStart) => {
    const result = createConsultationSchema.safeParse({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Calculus",
      localStart,
      timeZone: TIME_ZONE,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(zodFieldErrors(result.error).localStart?.[0]).toBe(
        "Choose a valid date and time.",
      );
    }
  });

  it.each(["2030-02-30T09:30", "2030-13-01T09:00", "2030-06-15T24:00", ""])(
    "rejects impossible calendar localStart %j",
    (localStart) => {
      const result = createConsultationSchema.safeParse({
        firstName: "Mia",
        lastName: "Chen",
        reason: "Calculus",
        localStart,
        timeZone: TIME_ZONE,
      });
      expect(result.success).toBe(false);
    },
  );

  it.each(["", "Mars/Olympus_Mons", "Australia/Melbourne; drop", 123])(
    "rejects invalid timeZone %j",
    (timeZone) => {
      const result = createConsultationSchema.safeParse({
        firstName: "Mia",
        lastName: "Chen",
        reason: "Calculus",
        localStart: LOCAL_START,
        timeZone,
      });

      expect(result.success).toBe(false);
      if (!result.success && typeof timeZone === "string") {
        expect(zodFieldErrors(result.error).timeZone?.[0]).toBe(
          "Choose a valid time zone.",
        );
      }
    },
  );

  it("rejects the legacy scheduledAt field and other unknown fields", () => {
    const result = createConsultationSchema.safeParse({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Calculus",
      scheduledAt: "2030-06-15T10:30:00.000Z",
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
      student_id: "22222222-2222-4222-8222-222222222222",
      status: "completed",
    });

    expect(result.success).toBe(false);
  });

  it("accepts names at 80 characters and reasons at 1000 characters, but rejects one more", () => {
    const atLimit = createConsultationSchema.safeParse({
      firstName: "a".repeat(80),
      lastName: "b".repeat(80),
      reason: "c".repeat(1000),
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
    });
    expect(atLimit.success).toBe(true);

    const overLimit = createConsultationSchema.safeParse({
      firstName: "a".repeat(81),
      lastName: "b".repeat(81),
      reason: "c".repeat(1001),
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
    });
    expect(overLimit.success).toBe(false);
    if (!overLimit.success) {
      const errors = zodFieldErrors(overLimit.error);
      expect(errors.firstName).toEqual(["First name must be 80 characters or fewer."]);
      expect(errors.lastName).toEqual(["Last name must be 80 characters or fewer."]);
      expect(errors.reason).toEqual(["Reason must be 1000 characters or fewer."]);
    }
  });

  it("handles missing and non-string values without throwing", () => {
    const result = createConsultationSchema.safeParse({
      firstName: 123,
      lastName: null,
      reason: ["not", "a", "string"],
      localStart: { value: LOCAL_START },
      timeZone: { zone: TIME_ZONE },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = zodFieldErrors(result.error);
      expect(errors.firstName).toEqual(["Enter a first name."]);
      expect(errors.lastName).toEqual(["Enter a last name."]);
      expect(errors.reason).toEqual(["Enter a reason for the consultation."]);
      expect(errors.localStart).toEqual(["Choose a valid date and time."]);
      expect(errors.timeZone).toEqual(["Choose a valid time zone."]);
    }

    expect(createConsultationSchema.safeParse(null).success).toBe(false);
    expect(createConsultationSchema.safeParse([]).success).toBe(false);
  });
});

describe("updateConsultationSchema", () => {
  it("accepts a reschedule payload with localStart and timeZone", () => {
    const result = updateConsultationSchema.safeParse({
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        localStart: LOCAL_START,
        timeZone: TIME_ZONE,
      });
    }
  });

  it.each(["scheduled", "completed", "cancelled"])(
    "accepts the %s status on its own",
    (status) => {
      const result = updateConsultationSchema.safeParse({ status });
      expect(result.success).toBe(true);
    },
  );

  it("rejects an unknown status", () => {
    const result = updateConsultationSchema.safeParse({ status: "archived" });
    expect(result.success).toBe(false);
  });

  it("rejects a payload with both schedule fields and status", () => {
    const result = updateConsultationSchema.safeParse({
      localStart: LOCAL_START,
      timeZone: TIME_ZONE,
      status: "completed",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an empty payload", () => {
    const result = updateConsultationSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(zodFieldErrors(result.error).localStart?.[0]).toBe(
        "Send either localStart and timeZone, or status.",
      );
    }
  });

  it("explains when only part of the schedule pair is supplied", () => {
    const onlyStart = updateConsultationSchema.safeParse({
      localStart: LOCAL_START,
    });
    const onlyZone = updateConsultationSchema.safeParse({
      timeZone: TIME_ZONE,
    });
    expect(onlyStart.success).toBe(false);
    expect(onlyZone.success).toBe(false);
    if (!onlyStart.success) {
      expect(zodFieldErrors(onlyStart.error).timeZone).toEqual([
        "Choose a valid time zone.",
      ]);
    }
    if (!onlyZone.success) {
      expect(zodFieldErrors(onlyZone.error).localStart).toEqual([
        "Choose a valid date and time.",
      ]);
    }
  });

  it("rejects arbitrary fields such as first_name, student_id or scheduledAt", () => {
    for (const body of [
      {
        first_name: "Someone",
        student_id: "22222222-2222-4222-8222-222222222222",
      },
      { scheduledAt: "2030-06-15T10:30:00.000Z" },
    ]) {
      expect(updateConsultationSchema.safeParse(body).success).toBe(false);
    }
  });

  it("rejects invalid localStart or non-string values", () => {
    for (const localStart of ["", "2030-06-15T09:30:00Z", 12345, null]) {
      const result = updateConsultationSchema.safeParse({
        localStart,
        timeZone: TIME_ZONE,
      });
      expect(result.success).toBe(false);
    }
  });
});

describe("isFutureInstant", () => {
  const now = Date.parse("2030-06-15T10:00:00.000Z");

  it("accepts an instant strictly after now", () => {
    expect(isFutureInstant("2030-06-15T10:00:01.000Z", now)).toBe(true);
  });

  it("rejects the current instant and the past", () => {
    expect(isFutureInstant("2030-06-15T10:00:00.000Z", now)).toBe(false);
    expect(isFutureInstant("2030-06-15T09:59:59.000Z", now)).toBe(false);
  });

  it("returns false for unparseable input instead of throwing", () => {
    expect(isFutureInstant("not-a-date", now)).toBe(false);
    expect(isFutureInstant("", now)).toBe(false);
  });

  it("exposes a plain message for the API and client", () => {
    expect(PAST_SCHEDULE_MESSAGE).toBe("Choose a date and time in the future.");
  });
});

describe("zodFieldErrors and firstFieldError", () => {
  it("groups multiple issues for the same field and uses 'form' for root issues", () => {
    const schema = z
      .object({
        firstName: z
          .string()
          .min(3, "Too short.")
          .regex(/^[A-Z]/, "Start with a capital letter."),
        nickname: z.string().optional(),
      })
      .refine((value) => value.nickname !== "forbidden", {
        message: "That nickname is not allowed.",
      });

    const shortLowercase = schema.safeParse({ firstName: "ab" });
    const rootIssue = schema.safeParse({ firstName: "Valid", nickname: "forbidden" });

    expect(shortLowercase.success).toBe(false);
    expect(rootIssue.success).toBe(false);
    if (!shortLowercase.success && !rootIssue.success) {
      expect(zodFieldErrors(shortLowercase.error).firstName.length).toBeGreaterThanOrEqual(2);
      expect(zodFieldErrors(shortLowercase.error).firstName).toContain("Too short.");
      expect(zodFieldErrors(rootIssue.error).form).toEqual([
        "That nickname is not allowed.",
      ]);
    }
  });

  it("returns the first error for a field and undefined when absent or empty", () => {
    const fieldErrors = { scheduledAt: ["First.", "Second."], reason: [] };
    expect(firstFieldError(fieldErrors, "scheduledAt")).toBe("First.");
    expect(firstFieldError(fieldErrors, "reason")).toBeUndefined();
    expect(firstFieldError(fieldErrors, "missing")).toBeUndefined();
    expect(firstFieldError(undefined, "scheduledAt")).toBeUndefined();
  });
});

describe("idParamSchema", () => {
  it("accepts a UUID and rejects malformed ids before they reach Postgres", () => {
    expect(
      idParamSchema.safeParse("11111111-1111-4111-8111-111111111111").success,
    ).toBe(true);
    expect(idParamSchema.safeParse("not-a-uuid").success).toBe(false);
    expect(idParamSchema.safeParse("1; drop table consultations").success).toBe(
      false,
    );
  });
});

describe("listConsultationsQuerySchema", () => {
  it("defaults to the first page with the default page size", () => {
    expect(listConsultationsQuerySchema.parse({})).toEqual({
      limit: DEFAULT_CONSULTATIONS_PAGE_SIZE,
      offset: 0,
    });
  });

  it("coerces valid numeric strings and accepts the boundaries", () => {
    expect(listConsultationsQuerySchema.parse({ limit: "1", offset: "0" })).toEqual({
      limit: 1,
      offset: 0,
    });
    expect(
      listConsultationsQuerySchema.parse({
        limit: String(MAX_CONSULTATIONS_PAGE_SIZE),
        offset: String(MAX_CONSULTATIONS_OFFSET),
      }),
    ).toEqual({
      limit: MAX_CONSULTATIONS_PAGE_SIZE,
      offset: MAX_CONSULTATIONS_OFFSET,
    });
  });

  it.each([
    [{ limit: "0" }, "limit"],
    [{ limit: "101" }, "limit"],
    [{ limit: "abc" }, "limit"],
    [{ limit: "2.5" }, "limit"],
    [{ offset: "-1" }, "offset"],
    [{ offset: "abc" }, "offset"],
    [{ offset: "100001" }, "offset"],
    [{ limit: "1.5" }, "limit"],
  ])("rejects %j with a field error under %s", (input, field) => {
    const result = listConsultationsQuerySchema.safeParse(input);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(zodFieldErrors(result.error)).toHaveProperty(field);
    }
  });
});

describe("isFutureScheduleViolation", () => {
  it("matches only the 23514 check violation raised by the future-time trigger", () => {
    expect(
      isFutureScheduleViolation({
        code: "23514",
        message: "Choose a date and time in the future.",
      }),
    ).toBe(true);
    expect(
      isFutureScheduleViolation({
        code: "23514",
        message: "check constraint violated",
      }),
    ).toBe(false);
    expect(
      isFutureScheduleViolation({
        code: "42501",
        message: "Choose a date and time in the future.",
      }),
    ).toBe(false);
    expect(isFutureScheduleViolation(null)).toBe(false);
    expect(isFutureScheduleViolation(undefined)).toBe(false);
  });
});
