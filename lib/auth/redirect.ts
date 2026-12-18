/**
 * Only allow same-origin, path-relative redirect targets such as "/dashboard".
 * Blocks protocol-relative ("//evil.example"), absolute URLs and backslashes.
 */
export function safeNextPath(
  value: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
