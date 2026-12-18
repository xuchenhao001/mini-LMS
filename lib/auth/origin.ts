const FALLBACK_LOCAL_ORIGIN = "http://localhost:3000";

/** Returns the configured public site origin when `NEXT_PUBLIC_SITE_URL` is a valid http(s) URL. */
export function getConfiguredSiteOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the origin used for email-confirmation redirects. Prefers the
 * explicitly configured `NEXT_PUBLIC_SITE_URL`; falls back to the request's
 * Origin header when it is a valid http(s) origin (local development), then to
 * the local development server.
 */
export function resolveSiteOrigin(requestOrigin?: string | null): string {
  const configured = getConfiguredSiteOrigin();
  if (configured) return configured;

  if (requestOrigin) {
    try {
      const url = new URL(requestOrigin);
      if (url.protocol === "https:" || url.protocol === "http:") {
        return url.origin;
      }
    } catch {
      // Fall through to the local development origin.
    }
  }

  return FALLBACK_LOCAL_ORIGIN;
}
