import type { Database } from "@/lib/supabase/database.types";
import type { UserRole } from "@/lib/auth/permissions";

export type { UserRole };

export type ConsultationStatus = Database["public"]["Enums"]["consultation_status"];
export type Consultation = Database["public"]["Tables"]["consultations"]["Row"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type ConsultationNote = Database["public"]["Tables"]["consultation_notes"]["Row"];
export type NotificationRow = Database["public"]["Tables"]["notifications"]["Row"];

/** Narrow identity passed from server helpers to layouts and pages. */
export type SessionUser = {
  id: string;
  email: string | null;
};

export type AuthenticatedProfile = Profile & {
  email: string | null;
};

export type AuthAccess = {
  roles: UserRole[];
  permissions: string[];
};

export type ApiErrorCode =
  | "bad_request"
  | "validation_error"
  | "unauthenticated"
  | "not_found"
  | "conflict"
  | "forbidden"
  | "unsupported_media_type"
  | "payload_too_large"
  | "rate_limited"
  | "internal_error";

export type ApiErrorPayload = {
  error: {
    code: ApiErrorCode;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
};

export type ApiSuccessPayload<T> = {
  data: T;
};

export type PaginationMeta = {
  limit: number;
  offset: number;
  total: number;
  hasMore: boolean;
};
