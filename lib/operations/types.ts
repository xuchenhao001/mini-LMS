import type { AvailabilityRule, TutorBookingContext } from "@/lib/scheduling/availability";
import type { ConsultationStatus } from "@/lib/consultations/types";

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

export type CoverQueuePage = {
  items: CoverQueueItem[];
  total: number;
  limit: number;
  offset: number;
};

export type ReassignmentCandidate = {
  tutor_id: string;
  display_name: string;
  eligible: boolean;
  unavailable_reason: string | null;
};

export type LeaveStatus = "requested" | "approved" | "declined" | "cancelled";
export type LeaveKind = "planned" | "sick" | "other";
export type LeaveTab = "pending" | "upcoming" | "history";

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
  decision_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by_email: string | null;
  affected_count: number;
};

export type LeaveCounts = {
  pending: number;
  upcoming: number;
  history: number;
};

export type LeaveListData = {
  tab: LeaveTab;
  items: LeaveRequestRow[];
  total: number;
  counts: LeaveCounts;
  limit: number;
  offset: number;
};

export type LeaveImpactSession = {
  id: string;
  student_name: string;
  scheduled_at: string;
  ends_at: string;
  duration_minutes: number;
  time_zone: string;
  has_open_cover: boolean;
};

export type LeaveImpact = {
  session_count: number;
  affected_count: number;
  sessions: LeaveImpactSession[];
};

export type LeaveReviewResult = {
  status: "approved" | "declined";
  decision_note: string | null;
  affected_sessions: number;
};

export type MyTimeOffRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  kind: LeaveKind;
  note: string | null;
  status: LeaveStatus;
  decision_note: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type PeopleRole = {
  code: string;
  label: string;
  description: string;
};

export type PeopleScope = "staff" | "students" | "all";

export type PersonRow = {
  id: string;
  email: string | null;
  display_name: string;
  roles: string[];
  tutor_active: boolean | null;
  is_last_admin: boolean;
  future_sessions_count: number;
};

export type PeopleCounts = {
  all: number;
  staff: number;
  students: number;
};

export type PeopleData = {
  roles: PeopleRole[];
  people: PersonRow[];
  total: number;
  counts: PeopleCounts;
  limit: number;
  offset: number;
};

export type AdminConsultationRow = {
  id: string;
  student_id: string;
  first_name: string;
  last_name: string;
  assigned_tutor_id: string | null;
  tutor_name: string;
  scheduled_at: string;
  ends_at: string;
  duration_minutes: number;
  time_zone: string;
  status: ConsultationStatus;
  reason: string | null;
  created_at: string;
};

export type AdminConsultationCounts = {
  all: number;
  scheduled: number;
  completed: number;
  cancelled: number;
  no_show: number;
};

export type AdminConsultationList = {
  items: AdminConsultationRow[];
  total: number;
  counts: AdminConsultationCounts;
  limit: number;
  offset: number;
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
  actions: string[];
  entity_types: string[];
  limit: number;
  offset: number;
};
