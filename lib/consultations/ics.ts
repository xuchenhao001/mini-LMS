import type { Consultation } from "@/lib/consultations/types";

/**
 * RFC 5545 calendar export for a consultation (single VEVENT).
 * Stored instants are UTC; DTSTART/DTEND use UTC form so calendar clients
 * place the event at the exact instant regardless of their local zone.
 */

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatUtcCompact(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Folds a content line at 75 octets with CRLF + space continuations. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (currentBytes + bytes > limit) {
      chunks.push(current);
      current = character;
      currentBytes = bytes;
      limit = 74; // continuation lines include a leading space
    } else {
      current += character;
      currentBytes += bytes;
    }
  }
  if (current) chunks.push(current);

  return chunks.join("\r\n ");
}

export function buildConsultationIcs(
  consultation: Pick<
    Consultation,
    | "id"
    | "first_name"
    | "last_name"
    | "reason"
    | "scheduled_at"
    | "duration_minutes"
    | "status"
  >,
  options: { dtstamp?: Date } = {},
): string {
  const start = new Date(consultation.scheduled_at);
  const end = new Date(start.getTime() + consultation.duration_minutes * 60_000);
  const stamp = options.dtstamp ?? new Date();
  const fullName = `${consultation.first_name} ${consultation.last_name}`;
  const status =
    consultation.status === "cancelled"
      ? "CANCELLED"
      : consultation.status === "completed"
        ? "CONFIRMED"
        : "CONFIRMED";

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Contour Learning Hub//Mini-LMS//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${consultation.id}@contour-learning-hub`,
    `DTSTAMP:${formatUtcCompact(stamp)}`,
    `DTSTART:${formatUtcCompact(start)}`,
    `DTEND:${formatUtcCompact(end)}`,
    `SUMMARY:${escapeIcsText(`Consultation for ${fullName}`)}`,
    `DESCRIPTION:${escapeIcsText(consultation.reason)}`,
    "LOCATION:Contour Learning Hub",
    `STATUS:${status}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

export function icsFileName(consultationId: string): string {
  return `contour-consultation-${consultationId.slice(0, 8)}.ics`;
}
