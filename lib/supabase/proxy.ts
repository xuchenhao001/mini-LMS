import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSsrCookieOptions } from "@/lib/supabase/cookies";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Refreshes the Supabase Auth session on each matched request and copies the
 * refreshed cookies/headers to both the downstream request and the response.
 *
 * Authorization is NOT decided here. Protected layouts re-check claims and
 * roles, and Route Handlers / RLS enforce data access.
 */
export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Missing Supabase environment variables. Copy .env.example to .env.local and fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookieOptions: getSsrCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });

        // Cache headers from @supabase/ssr keep CDNs/proxies from caching a
        // response that carries another user's refreshed session cookie.
        Object.entries(headers).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  // Do not run code between createServerClient and getClaims(): a token
  // refresh here must be the one that writes the updated cookies. getClaims
  // verifies the JWT signature (unlike getSession, which only decodes it).
  await supabase.auth.getClaims();

  // Keep the exact response object built by setAll so refreshed cookies survive.
  return supabaseResponse;
}
