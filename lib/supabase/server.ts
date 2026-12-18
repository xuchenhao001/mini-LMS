import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getSsrCookieOptions } from "@/lib/supabase/cookies";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Request-scoped Supabase client for Server Components, Server Actions and
 * Route Handlers. Always create a new client per request; never cache it.
 */
export async function createClient() {
  // Read request cookies before checking env. During a production build Next.js
  // tries to prerender pages; touching cookies() first lets Next detect that
  // these routes are request-scoped without needing env variables at build time.
  const cookieStore = await cookies();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Missing Supabase environment variables. Copy .env.example to .env.local and fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: getSsrCookieOptions(),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies. This is safe to ignore
          // because `proxy.ts` refreshes the session on every matched request.
        }
      },
    },
  });
}
