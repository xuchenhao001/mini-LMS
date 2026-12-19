import type { AvailabilityRule, TutorBookingContext } from "@/lib/scheduling/availability";

export type {
  AvailabilityRule,
  TutorBookingContext as BookingTutor,
};

export type ConsultationNoteSummary = {
  id: string;
  body: string;
  created_at: string;
};

export type ScheduleConsultation = {
  id: string;
  assigned_tutor_id?: string | null;
  tutor_name?: string;
  student_name: string;
  reason: string | null;
  scheduled_at: string;
  ends_at: string;
  duration_minutes: number;
  time_zone: string;
  status: "scheduled" | "completed" | "cancelled" | "no_show";
  has_open_handoff: boolean;
  notes?: ConsultationNoteSummary[];
};

export type ScheduleTimeOff = {
  id: string;
  tutor_id?: string;
  tutor_name?: string;
  starts_at: string;
  ends_at: string;
  kind: "planned" | "sick" | "other";
  status: "requested" | "approved" | "declined" | "cancelled";
  note?: string | null;
};

export type TutorSummary = {
  id: string;
  display_name: string;
  is_active: boolean;
};

export type TutorScheduleData = {
  consultations: ScheduleConsultation[];
  availability: AvailabilityRule[];
  time_off: ScheduleTimeOff[];
};

export type TeamScheduleData = {
  consultations: ScheduleConsultation[];
  tutors: TutorSummary[];
  time_off: ScheduleTimeOff[];
};

export type MyAvailability = {
  active: boolean;
  rules: AvailabilityRule[];
};

export type CoverQueueItem = {
  handoff_id: string;
  consultation_id: string;
  student_name: string;
  scheduled_at: string;
  ends_at: string;
  duration_minutes: number;
  time_zone: string;
  assigned_tutor_id: string | null;
  assigned_tutor_name: string;
  reason: "tutor_leave" | "tutor_request" | "admin";
  note: string | null;
  handoff_created_at: string;
};

export type ReassignmentCandidate = {
  tutor_id: string;
  display_name: string;
  eligible: boolean;
  unavailable_reason: string | null;
};

export type LeaveStatus = "requested" | "approved" | "declined" | "cancelled";
export type LeaveKind = "planned" | "sick" | "other";

export type LeaveRequestRow = {
  id: string;
  tutor_id: string;
  tutor_name: string;
  tutor_email: string | null;
  starts_at: string;
  ends_at: string;
  kind: LeaveKind;
  note: string | null;
  status: LeaveStatus;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by_email: string | null;
};

export type MyTimeOffRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  kind: LeaveKind;
  note: string | null;
  status: LeaveStatus;
  reviewed_at: string | null;
  created_at: string;
};

export type PeopleRole = {
  code: string;
  label: string;
  description: string;
};

export type PersonRow = {
  id: string;
  email: string | null;
  display_name: string;
  roles: string[];
  tutor_active: boolean | null;
};

export type PeopleData = {
  roles: PeopleRole[];
  people: PersonRow[];
};

export type AuditEventRow = {
  id: number;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type AuditData = {
  events: AuditEventRow[];
  total: number;
};
