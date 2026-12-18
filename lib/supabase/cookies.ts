/**
 * Cookie options shared by the server client and the proxy session refresh.
 *
 * The app has no browser-side Supabase client: session cookies are only ever
 * read and written on the server (proxy, Server Components, Server Actions and
 * Route Handlers), so they can be HttpOnly and Secure in production.
 */
export function getSsrCookieOptions() {
  return {
    path: "/",
    sameSite: "lax" as const,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  };
}
