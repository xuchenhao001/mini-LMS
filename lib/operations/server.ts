import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import type {
  AuditData,
  AvailabilityRule,
  BookingTutor,
  CoverQueueItem,
  LeaveRequestRow,
  MyAvailability,
  MyTimeOffRow,
  PeopleData,
  ReassignmentCandidate,
  ScheduleConsultation,
  ScheduleTimeOff,
  TeamScheduleData,
  TutorScheduleData,
  TutorSummary,
} from "@/lib/operations/types";

type Client = SupabaseClient<Database>;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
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

export async function getCoverQueue(supabase: Client): Promise<CoverQueueItem[]> {
  const { data, error } = await supabase.rpc("get_cover_queue");
  if (error) {
    console.error("get_cover_queue failed:", error.message);
    throw new Error("Could not load the cover queue.");
  }
  return array<CoverQueueItem>(data);
}

export async function getReassignmentCandidates(
  supabase: Client,
  consultationId: string,
): Promise<ReassignmentCandidate[]> {
  const { data, error } = await supabase.rpc("get_reassignment_candidates", {
    p_consultation_id: consultationId,
  });
  if (error) {
    console.error("get_reassignment_candidates failed:", error.message);
    throw new Error("Could not load tutor candidates.");
  }
  return array<ReassignmentCandidate>(data);
}

export async function listMyTimeOff(supabase: Client): Promise<MyTimeOffRow[]> {
  const { data, error } = await supabase.rpc("list_my_time_off");
  if (error) {
    console.error("list_my_time_off failed:", error.message);
    throw new Error("Could not load your leave.");
  }
  return array<MyTimeOffRow>(data);
}

export async function listLeaveRequests(
  supabase: Client,
): Promise<LeaveRequestRow[]> {
  const { data, error } = await supabase.rpc("list_leave_requests");
  if (error) {
    console.error("list_leave_requests failed:", error.message);
    throw new Error("Could not load leave requests.");
  }
  return array<LeaveRequestRow>(data);
}

export async function getPeopleData(supabase: Client): Promise<PeopleData> {
  const { data, error } = await supabase.rpc("admin_list_people");
  if (error) {
    console.error("admin_list_people failed:", error.message);
    throw new Error("Could not load people.");
  }
  const root = record(data);
  return {
    roles: array(root.roles),
    people: array(root.people),
  };
}

export async function getAuditEvents(
  supabase: Client,
  limit: number,
  offset: number,
): Promise<AuditData> {
  const { data, error } = await supabase.rpc("list_audit_events", {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) {
    console.error("list_audit_events failed:", error.message);
    throw new Error("Could not load the audit log.");
  }
  const root = record(data);
  return {
    events: array(root.events),
    total: Number(root.total ?? 0),
  };
}
