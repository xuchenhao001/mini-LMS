import { describe, expect, it } from "vitest";

import {
  buildConsultationIcs,
  escapeIcsText,
  foldIcsLine,
  icsFileName,
} from "@/lib/consultations/ics";
import { makeConsultation } from "@/tests/helpers/fixtures";

describe("escapeIcsText and foldIcsLine", () => {
  it("escapes backslashes, newlines, semicolons and commas", () => {
    expect(escapeIcsText("Line 1\nLine 2; a,b\\c")).toBe(
      "Line 1\\nLine 2\\; a\\,b\\\\c",
    );
  });

  it("leaves short lines intact and folds long UTF-8 lines within 75 octets", () => {
    expect(foldIcsLine("SUMMARY:Short")).toBe("SUMMARY:Short");
    const long = `DESCRIPTION:${"é".repeat(50)}`;
    const folded = foldIcsLine(long);
    const lines = folded.split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.slice(1).every((line) => line.startsWith(" "))).toBe(true);
    for (const line of lines) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(long);
  });
});

describe("buildConsultationIcs", () => {
  const consultation = makeConsultation({
    scheduled_at: "2030-06-14T23:30:00.000Z",
    duration_minutes: 60,
    reason: "Calculus; SAC prep, week 3",
    status: "scheduled",
  });

  it("produces a deterministic single-event UTC calendar file", () => {
    const ics = buildConsultationIcs(consultation, {
      dtstamp: new Date("2030-06-01T00:00:00.000Z"),
    });

    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("VERSION:2.0\r\n");
    expect(ics).toContain(`UID:${consultation.id}@contour-learning-hub\r\n`);
    expect(ics).toContain("DTSTAMP:20300601T000000Z\r\n");
    expect(ics).toContain("DTSTART:20300614T233000Z\r\n");
    expect(ics).toContain("DTEND:20300615T003000Z\r\n");
    expect(ics).toContain("SUMMARY:Consultation for Mia Chen\r\n");
    expect(ics).toContain(
      "DESCRIPTION:Calculus\\; SAC prep\\, week 3\r\n",
    );
    expect(ics).toContain("STATUS:CONFIRMED\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("marks cancelled consultations as CANCELLED and derives a safe filename", () => {
    const cancelled = buildConsultationIcs(
      { ...consultation, status: "cancelled" },
      { dtstamp: new Date("2030-06-01T00:00:00.000Z") },
    );
    expect(cancelled).toContain("STATUS:CANCELLED\r\n");
    expect(icsFileName(consultation.id)).toBe(
      "contour-consultation-aaaaaaaa.ics",
    );
  });
});
