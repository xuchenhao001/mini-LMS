import { uuidSchema } from "@/lib/operations/validation";

export type NotificationCursor = {
  createdAt: string;
  id: string;
};

const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Parses a `?before=<createdAt>|<id>` notification cursor. Timestamps keep
 * their original database precision (milliseconds or microseconds) and are
 * restricted to a safe timestamp shape before being interpolated into a
 * PostgREST filter.
 */
export function parseNotificationCursor(
  raw: string | undefined,
): NotificationCursor | null {
  if (!raw) return null;
  const separator = raw.lastIndexOf("|");
  if (separator <= 0) return null;
  const createdAt = raw.slice(0, separator);
  const id = raw.slice(separator + 1);
  if (
    !TIMESTAMP_PATTERN.test(createdAt) ||
    Number.isNaN(Date.parse(createdAt)) ||
    !uuidSchema.safeParse(id).success
  ) {
    return null;
  }
  return { createdAt, id };
}

export function encodeNotificationCursor(cursor: NotificationCursor): string {
  return encodeURIComponent(`${cursor.createdAt}|${cursor.id}`);
}

/** PostgREST `or` filter selecting rows strictly older than the cursor. */
export function notificationCursorFilter(cursor: NotificationCursor): string {
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`;
}
