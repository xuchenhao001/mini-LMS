import type {
  FeedbackOutcome,
  FeedbackResolutionCode,
  FeedbackView,
  FollowUpStatus,
} from "@/lib/feedback/taxonomy";

export type FeedbackReasonCount = {
  code: string;
  count: number;
};

export type FeedbackOutcomeCounts = {
  solved: number;
  partly: number;
  not_solved: number;
};

export type PendingFeedbackItem = {
  consultation_id: string;
  available_at: string;
  expires_at: string;
  scheduled_at: string;
  ends_at: string;
  time_zone: string;
  tutor_name: string;
};

export type MyFeedbackSummary = {
  consultation_id: string;
  outcome: FeedbackOutcome;
  follow_up_requested: boolean;
  follow_up_status: FollowUpStatus | null;
  submitted_at: string;
  updated_at: string;
  can_edit_until: string;
  editable: boolean;
  voided_at: string | null;
};

export type MyFeedbackState = {
  pending: PendingFeedbackItem[];
  feedback: MyFeedbackSummary[];
};

export type StudentFeedbackConsultation = {
  id: string;
  scheduled_at: string;
  ends_at: string;
  time_zone: string;
  duration_minutes: number;
  reason: string;
  status: "scheduled" | "completed" | "cancelled" | "no_show";
  tutor_name: string;
};

export type StudentFeedbackInvite = {
  available_at: string;
  expires_at: string;
  submitted_at: string | null;
  dismissed_at: string | null;
  state: "open" | "not_open" | "expired" | "submitted";
};

export type StudentFeedbackRecord = {
  id: string;
  outcome: FeedbackOutcome;
  reason_codes: string[];
  comment: string | null;
  follow_up_requested: boolean;
  follow_up_status: FollowUpStatus | null;
  created_at: string;
  updated_at: string;
  can_edit_until: string;
  editable: boolean;
  voided_at: string | null;
};

export type StudentFeedbackPageData = {
  consultation: StudentFeedbackConsultation;
  invite: StudentFeedbackInvite | null;
  feedback: StudentFeedbackRecord | null;
};

export type PreviousTutorFeedback = {
  response_count: number;
  outcomes: FeedbackOutcomeCounts;
};

export type TutorFeedbackSummary = {
  period_days: number;
  minimum_responses: number;
  minimum_theme_mentions: number;
  suppressed: boolean;
  completed_count: number | null;
  response_count: number | null;
  response_rate: number | null;
  outcomes: FeedbackOutcomeCounts | null;
  helped: FeedbackReasonCount[];
  themes: FeedbackReasonCount[];
  previous: PreviousTutorFeedback | null;
};

export type FollowUpSummary = {
  open: number;
  contacted: number;
  resolved: number;
  closed: number;
  oldest_active_at: string | null;
};

export type TutorAnalyticsRow = {
  tutor_id: string;
  tutor_name: string;
  eligible_count: number;
  response_count: number;
  suppressed: boolean;
  outcomes: FeedbackOutcomeCounts | null;
  active_follow_ups: number;
};

export type FeedbackTrendPoint = {
  week_start: string;
  solved: number;
  partly: number;
  not_solved: number;
};

export type FeedbackAnalytics = {
  period_days: number;
  tutor_id: string | null;
  time_zone: string;
  minimum_responses: number;
  eligible_count: number;
  response_count: number;
  response_rate: number | null;
  suppressed: boolean;
  solved_rate: number | null;
  outcomes: FeedbackOutcomeCounts | null;
  helped: FeedbackReasonCount[];
  partly_reasons: FeedbackReasonCount[];
  barriers: FeedbackReasonCount[];
  trend: FeedbackTrendPoint[];
  follow_ups: FollowUpSummary;
  resolutions: FeedbackReasonCount[];
  by_tutor: TutorAnalyticsRow[];
  generated_at: string;
};

export type FeedbackResponseListItem = {
  feedback_id: string;
  consultation_id: string;
  outcome: FeedbackOutcome;
  reason_codes: string[];
  comment: string | null;
  follow_up_requested: boolean;
  follow_up_status: FollowUpStatus | null;
  resolution_code: FeedbackResolutionCode | null;
  assignee_name: string;
  flagged_at: string | null;
  flag_reason: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
  tutor_id: string | null;
  tutor_name: string;
  student_name: string | null;
  student_email: string | null;
  student_hidden: boolean;
  scheduled_at: string;
  time_zone: string;
  opened_at: string | null;
};

export type FeedbackResponseList = {
  view: FeedbackView;
  limit: number;
  offset: number;
  total: number;
  items: FeedbackResponseListItem[];
};

export type FeedbackCaseNote = {
  id: string;
  author_name: string;
  body: string;
  created_at: string;
};

export type FeedbackCaseFollowUp = {
  feedback_id: string;
  status: FollowUpStatus;
  assignee_id: string | null;
  assignee_name: string;
  resolution_code: FeedbackResolutionCode | null;
  resolution_note: string | null;
  opened_at: string;
  first_contacted_at: string | null;
  closed_at: string | null;
  updated_at: string;
};

export type FeedbackCase = {
  feedback: {
    id: string;
    consultation_id: string;
    outcome: FeedbackOutcome;
    reason_codes: string[];
    comment: string | null;
    follow_up_requested: boolean;
    flagged_at: string | null;
    flag_reason: string | null;
    voided_at: string | null;
    void_reason: string | null;
    created_at: string;
    updated_at: string;
    can_edit_until: string;
  };
  consultation: {
    id: string;
    scheduled_at: string;
    ends_at: string;
    time_zone: string;
    duration_minutes: number;
    status: "scheduled" | "completed" | "cancelled" | "no_show";
    brief: string | null;
  };
  tutor: {
    id: string | null;
    display_name: string;
  };
  student: {
    hidden: boolean;
    display_name: string | null;
    email: string | null;
  };
  follow_up: FeedbackCaseFollowUp | null;
  notes: FeedbackCaseNote[];
};

export type RevealedStudent = {
  feedback_id: string;
  display_name: string;
  email: string | null;
};

export type SavedFeedback = {
  id: string;
  consultation_id: string;
  outcome: FeedbackOutcome;
  reason_codes: string[];
  comment: string | null;
  follow_up_requested: boolean;
  follow_up_status: FollowUpStatus | null;
  created_at: string;
  updated_at: string;
  can_edit_until: string;
  edited: boolean;
};
