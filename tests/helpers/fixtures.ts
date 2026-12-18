import type { AuthContext } from "@/lib/auth/session";
import type { ApiAuthResult } from "@/lib/api/session";
import type {
  Consultation,
  Profile,
  SessionUser,
  UserRole,
} from "@/lib/consultations/types";

export const STUDENT_ID = "11111111-1111-4111-8111-111111111111";
export const OTHER_STUDENT_ID = "22222222-2222-4222-8222-222222222222";
export const ADMIN_ID = "33333333-3333-4333-8333-333333333333";
export const CONSULTATION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/** Saturday 15 June 2030, 9:30 am Australia/Melbourne (within default policy). */
export const FUTURE_LOCAL_START = "2030-06-15T09:30";
export const FUTURE_TIME_ZONE = "Australia/Melbourne";
export const FUTURE_ISO = "2030-06-14T23:30:00.000Z";

export function makeProfile(
  role: UserRole = "student",
  overrides: Partial<Profile> = {},
): Profile {
  const id = role === "admin" ? ADMIN_ID : STUDENT_ID;
  return {
    id,
    role,
    created_at: "2030-01-01T00:00:00.000Z",
    updated_at: "2030-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeUser(
  email: string | null = "mia.chen@example.com",
  id: string = STUDENT_ID,
): SessionUser {
  return { id, email };
}

export function makeConsultation(
  overrides: Partial<Consultation> = {},
): Consultation {
  return {
    id: CONSULTATION_ID,
    student_id: STUDENT_ID,
    first_name: "Mia",
    last_name: "Chen",
    reason: "Maths Methods 1/2 — calculus and SAC preparation.",
    scheduled_at: FUTURE_ISO,
    time_zone: FUTURE_TIME_ZONE,
    duration_minutes: 60,
    status: "scheduled",
    created_at: "2030-01-01T00:00:00.000Z",
    updated_at: "2030-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/**
 * Builds an ApiAuthResult backed by the given fake Supabase client. The fake
 * client only implements the query builder methods used by the handlers, so
 * it is cast through `unknown` to the real client type.
 */
export function makeAuthResult(options: {
  supabase: unknown;
  user?: SessionUser;
  role?: UserRole;
  email?: string | null;
}): ApiAuthResult {
  const user = options.user ?? makeUser(options.email ?? "mia.chen@example.com");
  const profileRow = makeProfile(options.role ?? "student", {
    id: user.id,
  });
  const context: AuthContext = {
    supabase: options.supabase as AuthContext["supabase"],
    user,
    profile: { ...profileRow, email: user.email },
  };

  return { context, response: null };
}
