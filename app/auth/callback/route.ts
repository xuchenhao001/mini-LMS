import { NextResponse, type NextRequest } from "next/server";

import { getConfiguredSiteOrigin } from "@/lib/auth/origin";
import { safeNextPath } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";

/**
 * PKCE callback for Supabase Auth email confirmation links. Exchanges the
 * one-time `code` for a cookie-backed session and redirects to the sanitised
 * `next` path (default `/dashboard`).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const origin = getConfiguredSiteOrigin() ?? new URL(request.url).origin;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=confirmation", origin));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("Auth callback exchange failed:", error.code, error.message);
    return NextResponse.redirect(new URL("/login?error=confirmation", origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
