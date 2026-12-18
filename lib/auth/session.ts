import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import type {
  AuthenticatedProfile,
  Profile,
  SessionUser,
} from "@/lib/consultations/types";

export type AuthContext = {
  supabase: SupabaseClient<Database>;
  user: SessionUser;
  profile: AuthenticatedProfile;
};

/**
 * Decodes the verified identity from a request-scoped client's claims. Uses
 * `auth.getClaims()` so the JWT signature is checked; `getSession()` alone is
 * never trusted for auth. Returns null when there is no valid session.
 */
async function getVerifiedUser(
  supabase: SupabaseClient<Database>,
): Promise<SessionUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  if (error) return null;

  const claims = data?.claims;
  if (!claims?.sub) return null;

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
  };
}

/** Returns the verified session user, or null. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createClient();
  return getVerifiedUser(supabase);
}

/**
 * Full server-side request context: verified user, RLS-scoped Supabase client
 * and the user's database profile (including role). Returns null when there is
 * no valid session. Throws when a session exists without a profile, because
 * that means the database trigger/migration is missing rather than a normal
 * signed-out state.
 *
 * Memoised with React `cache()` so the layout and page guards (which render
 * concurrently) share one claims verification and one profile query per
 * request. Outside a React render context (e.g. unit tests) it simply calls
 * through.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await createClient();
  const user = await getVerifiedUser(supabase);
  if (!user) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  if (profileError) {
    console.error("Could not load profile:", profileError.message);
    throw new Error("Could not load your profile.");
  }

  if (!profile) {
    throw new Error(
      "Your account has no profile row. Run the Supabase migrations so the profile trigger is installed.",
    );
  }

  return {
    supabase,
    user,
    profile: { ...profile, email: user.email },
  };
});

/** Layout/page guard: redirects signed-out visitors to /login. */
export async function requireProfile(): Promise<AuthContext> {
  const context = await getAuthContext();
  if (!context) redirect("/login");
  return context;
}

/** Page guard for admin screens: non-admins are sent back to their dashboard. */
export async function requireAdmin(): Promise<AuthContext> {
  const context = await requireProfile();
  if (context.profile.role !== "admin") redirect("/dashboard");
  return context;
}
