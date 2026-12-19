import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  AdminConsultationCounts,
  AdminConsultationList,
  AdminConsultationRow,
  AuditData,
  AuditEventRow,
  AvailabilityRule,
  BookingTutor,
  CoverQueueItem,
  CoverQueuePage,
  LeaveCounts,
  LeaveKind,
  LeaveListData,
  LeaveRequestRow,
  LeaveStatus,
  LeaveTab,
  MyAvailability,
  MyTimeOffRow,
  PeopleCounts,
  PeopleData,
  PeopleRole,
  PeopleScope,
  PersonRow,
  ScheduleConsultation,
  ScheduleTimeOff,
  TeamScheduleData,
  TutorScheduleData,
  TutorSummary,
} from "@/lib/operations/types";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function numberValue(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asBookingTutor(value: unknown): BookingTutor {
  const row = record(value);
  return {
    id: String(row.id ?? ""),
    display_name: String(row.display_name ?? "Tutor"),
    rules: array<AvailabilityRule>(row.rules),
    time_off: array(row.time_off),
    busy: array(row.busy),
  };
}

function asPersonRow(value: unknown): PersonRow {
  const row = record(value);
  return {
    id: String(row.id ?? ""),
    email: stringOrNull(row.email),
    display_name: String(row.display_name ?? ""),
    roles: array<string>(row.roles).map(String),
    tutor_active:
      typeof row.tutor_active === "boolean" ? row.tutor_active : null,
    is_last_admin: row.is_last_admin === true,
    future_sessions_count: numberValue(row.future_sessions_count),
  };
}

export async function getBookableTutors(supabase: Client): Promise<BookingTutor[]> {
  const { data, error } = await supabase.rpc("list_bookable_tutors");
  if (error) {
    console.error("list_bookable_tutors failed:", error.message);
    throw new Error("Could not load available tutors.");
  }
  return array<unknown>(data).map(asBookingTutor);
}

export async function getTutorSchedule(
  supabase: Client,
  fromIso: string,
  toIso: string,
): Promise<TutorScheduleData> {
  const { data, error } = await supabase.rpc("get_tutor_schedule", {
    p_from: fromIso,
    p_to: toIso,
  });
  if (error) {
    console.error("get_tutor_schedule failed:", error.message);
    throw new Error("Could not load your schedule.");
  }
  const root = record(data);
  return {
    consultations: array<ScheduleConsultation>(root.consultations),
    availability: array<AvailabilityRule>(root.availability),
    time_off: array<ScheduleTimeOff>(root.time_off),
  };
}

export async function getTeamSchedule(
  supabase: Client,
  fromIso: string,
  toIso: string,
  tutorId?: string,
): Promise<TeamScheduleData> {
  const { data, error } = await supabase.rpc("get_team_schedule", {
    p_from: fromIso,
    p_to: toIso,
    p_tutor_id: tutorId ?? undefined,
  });
  if (error) {
    console.error("get_team_schedule failed:", error.message);
    throw new Error("Could not load the team schedule.");
  }
  const root = record(data);
  return {
    consultations: array<ScheduleConsultation>(root.consultations),
    tutors: array<TutorSummary>(root.tutors),
    time_off: array<ScheduleTimeOff>(root.time_off),
  };
}

export async function getMyAvailability(
  supabase: Client,
): Promise<MyAvailability> {
  const { data, error } = await supabase.rpc("get_my_availability");
  if (error) {
    console.error("get_my_availability failed:", error.message);
    throw new Error("Could not load your availability.");
  }
  const root = record(data);
  return {
    active: root.active === true,
    rules: array<AvailabilityRule>(root.rules),
  };
}

export async function listTutors(supabase: Client): Promise<TutorSummary[]> {
  const { data, error } = await supabase.rpc("list_tutors");
  if (error) {
    console.error("list_tutors failed:", error.message);
    throw new Error("Could not load tutors.");
  }
  return (array<Record<string, unknown>>(data)).map((row) => ({
    id: String(row.user_id),
    display_name: String(row.display_name ?? "Tutor"),
    is_active: row.is_active === true,
  }));
}

export async function listCoverQueue(
  supabase: Client,
  input: { limit: number; offset: number },
): Promise<CoverQueuePage> {
  const { data, error } = await supabase.rpc("list_cover_queue", {
    p_limit: input.limit,
    p_offset: input.offset,
  });
  if (error) {
    console.error("list_cover_queue failed:", error.message);
    throw new Error("Could not load the cover queue.");
  }
  const root = record(data);
  return {
    items: array<CoverQueueItem>(root.items),
    total: numberValue(root.total),
    limit: numberValue(root.limit, input.limit),
    offset: numberValue(root.offset, input.offset),
  };
}

export async function listMyTimeOff(
  supabase: Client,
  input: { limit: number; offset: number } = { limit: 50, offset: 0 },
): Promise<MyTimeOffRow[]> {
  const { data, error } = await supabase.rpc("list_my_time_off", {
    p_limit: input.limit,
    p_offset: input.offset,
  });
  if (error) {
    console.error("list_my_time_off failed:", error.message);
    throw new Error("Could not load your leave.");
  }
  return array<Record<string, unknown>>(data).map((row) => ({
    id: String(row.id),
    starts_at: String(row.starts_at),
    ends_at: String(row.ends_at),
    kind: row.kind as LeaveKind,
    note: stringOrNull(row.note),
    status: row.status as LeaveStatus,
    decision_note: stringOrNull(row.decision_note),
    reviewed_at: stringOrNull(row.reviewed_at),
    created_at: String(row.created_at),
  }));
}

export async function listLeaveRequests(
  supabase: Client,
  input: {
    tab: LeaveTab;
    tutorId?: string;
    status?: LeaveStatus;
    kind?: LeaveKind;
    fromIso?: string;
    toIso?: string;
    limit: number;
    offset: number;
  },
): Promise<LeaveListData> {
  const { data, error } = await supabase.rpc("list_leave_requests", {
    p_tab: input.tab,
    p_tutor_id: input.tutorId,
    p_status: input.status,
    p_kind: input.kind,
    p_from: input.fromIso,
    p_to: input.toIso,
    p_limit: input.limit,
    p_offset: input.offset,
  });
  if (error) {
    console.error("list_leave_requests failed:", error.message);
    throw new Error("Could not load leave requests.");
  }
  const root = record(data);
  const counts = record(root.counts);
  return {
    tab: (root.tab as LeaveTab | undefined) ?? input.tab,
    items: array<LeaveRequestRow>(root.items),
    total: numberValue(root.total),
    counts: {
      pending: numberValue(counts.pending),
      upcoming: numberValue(counts.upcoming),
      history: numberValue(counts.history),
    } satisfies LeaveCounts,
    limit: numberValue(root.limit, input.limit),
    offset: numberValue(root.offset, input.offset),
  };
}

export async function listPeople(
  supabase: Client,
  input: {
    query?: string;
    scope: PeopleScope;
    limit: number;
    offset: number;
  },
): Promise<PeopleData> {
  const { data, error } = await supabase.rpc("admin_list_people", {
    p_query: input.query || undefined,
    p_scope: input.scope,
    p_limit: input.limit,
    p_offset: input.offset,
  });
  if (error) {
    console.error("admin_list_people failed:", error.message);
    throw new Error("Could not load people.");
  }
  const root = record(data);
  const counts = record(root.counts);
  return {
    roles: array<PeopleRole>(root.roles),
    people: array<unknown>(root.people).map(asPersonRow),
    total: numberValue(root.total),
    counts: {
      all: numberValue(counts.all),
      staff: numberValue(counts.staff),
      students: numberValue(counts.students),
    } satisfies PeopleCounts,
    limit: numberValue(root.limit, input.limit),
    offset: numberValue(root.offset, input.offset),
  };
}

export async function getPersonDetail(
  supabase: Client,
  userId: string,
): Promise<PersonRow | null> {
  const { data, error } = await supabase.rpc("admin_get_person", {
    p_user_id: userId,
  });
  if (error) {
    if (error.code === "P0002" || error.code === "PGRST116") return null;
    console.error("admin_get_person failed:", error.message);
    throw new Error("Could not load this person.");
  }
  if (!data) return null;
  return asPersonRow(data);
}

export async function listAdminConsultations(
  supabase: Client,
  input: {
    query?: string;
    status?: string;
    fromIso?: string;
    toIso?: string;
    tutorId?: string;
    sort: "asc" | "desc";
    limit: number;
    offset: number;
  },
): Promise<AdminConsultationList> {
  const { data, error } = await supabase.rpc("list_admin_consultations", {
    p_query: input.query || undefined,
    p_status: input.status || undefined,
    p_from: input.fromIso,
    p_to: input.toIso,
    p_tutor_id: input.tutorId,
    p_sort: input.sort,
    p_limit: input.limit,
    p_offset: input.offset,
  });
  if (error) {
    console.error("list_admin_consultations failed:", error.message);
    throw new Error("Could not load all consultations.");
  }
  const root = record(data);
  const counts = record(root.counts);
  return {
    items: array<AdminConsultationRow>(root.items),
    total: numberValue(root.total),
    counts: {
      all: numberValue(counts.all),
      scheduled: numberValue(counts.scheduled),
      completed: numberValue(counts.completed),
      cancelled: numberValue(counts.cancelled),
      no_show: numberValue(counts.no_show),
    } satisfies AdminConsultationCounts,
    limit: numberValue(root.limit, input.limit),
    offset: numberValue(root.offset, input.offset),
  };
}

export async function getAdminConsultation(
  supabase: Client,
  consultationId: string,
): Promise<AdminConsultationRow | null> {
  const { data, error } = await supabase.rpc("get_admin_consultation", {
    p_consultation_id: consultationId,
  });
  if (error) {
    if (error.code === "P0002" || error.code === "PGRST116") return null;
    console.error("get_admin_consultation failed:", error.message);
    throw new Error("Could not load this consultation.");
  }
  if (!data) return null;
  return data as unknown as AdminConsultationRow;
}

export async function getAuditEvents(
  supabase: Client,
  input: {
    limit: number;
    offset: number;
    query?: string;
    action?: string;
    entityType?: string;
    fromIso?: string;
    toIso?: string;
  },
): Promise<AuditData> {
  const { data, error } = await supabase.rpc("list_audit_events", {
    p_limit: input.limit,
    p_offset: input.offset,
    p_query: input.query || undefined,
    p_action: input.action || undefined,
    p_entity_type: input.entityType || undefined,
    p_from: input.fromIso,
    p_to: input.toIso,
  });
  if (error) {
    console.error("list_audit_events failed:", error.message);
    throw new Error("Could not load the audit log.");
  }
  const root = record(data);
  return {
    events: array<AuditEventRow>(root.events),
    total: numberValue(root.total),
    actions: array<string>(root.actions).map(String),
    entity_types: array<string>(root.entity_types).map(String),
    limit: numberValue(root.limit, input.limit),
    offset: numberValue(root.offset, input.offset),
  };
}
