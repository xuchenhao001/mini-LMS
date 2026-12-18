const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const INTERNAL_BASE = new URL("https://internal.invalid");

/**
 * Only allow same-origin, path-relative redirect targets such as "/dashboard".
 *
 * Rejects:
 *   - protocol-relative ("//evil.example") and absolute URLs,
 *   - backslashes,
 *   - control characters (URL parsing strips tabs/newlines, so "/\t/evil.example"
 *     would otherwise become the protocol-relative "//evil.example").
 *
 * The value is then parsed against an internal origin and must stay on it. The
 * normalised result must still be a single-slash path: dot-segment resolution
 * can turn inputs like "/.//evil.example" or "/a/..//evil.example" into the
 * protocol-relative pathname "//evil.example".
 */
export function safeNextPath(
  value: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    CONTROL_CHARACTERS.test(value)
  ) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(value, INTERNAL_BASE);
  } catch {
    return fallback;
  }

  if (parsed.origin !== INTERNAL_BASE.origin) return fallback;

  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (!path.startsWith("/") || path.startsWith("//")) return fallback;
  return path;
}
