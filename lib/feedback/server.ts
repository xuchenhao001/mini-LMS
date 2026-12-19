import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  FeedbackAnalytics,
  FeedbackCase,
  FeedbackResponseList,
  FeedbackResponseListItem,
  MyFeedbackState,
  StudentFeedbackPageData,
  TutorFeedbackSummary,
} from "@/lib/feedback/types";
import type { FeedbackView } from "@/lib/feedback/taxonomy";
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

function isMissing(error: { code?: string | null } | null): boolean {
  return error?.code === "P0002" || error?.code === "PGRST116";
}

export async function getMyFeedbackState(
  supabase: Client,
): Promise<MyFeedbackState> {
  const { data, error } = await supabase.rpc("get_my_feedback_state");
  if (error) {
    console.error("get_my_feedback_state failed:", error.message);
    throw new Error("Could not load your feedback.");
  }
  const root = record(data);
  return {
    pending: array(root.pending),
    feedback: array(root.feedback),
  };
}

export async function getMyFeedbackPage(
  supabase: Client,
  consultationId: string,
): Promise<StudentFeedbackPageData | null> {
  const { data, error } = await supabase.rpc("get_my_feedback_page", {
    p_consultation_id: consultationId,
  });
  if (error) {
    if (isMissing(error)) return null;
    console.error("get_my_feedback_page failed:", error.message);
    throw new Error("Could not load this consultation's feedback.");
  }
  const root = record(data);
  return {
    consultation: root.consultation as StudentFeedbackPageData["consultation"],
    invite: (root.invite as StudentFeedbackPageData["invite"] | null) ?? null,
    feedback: (root.feedback as StudentFeedbackPageData["feedback"] | null) ?? null,
  };
}

export async function getMyTutorFeedbackSummary(
  supabase: Client,
  days: number,
): Promise<TutorFeedbackSummary> {
  const { data, error } = await supabase.rpc("get_my_feedback_summary", {
    p_days: days,
  });
  if (error) {
    console.error("get_my_feedback_summary failed:", error.message);
    throw new Error("Could not load student feedback.");
  }
  const root = record(data);
  return {
    period_days: Number(root.period_days ?? days),
    minimum_responses: Number(root.minimum_responses ?? 5),
    minimum_theme_mentions: Number(root.minimum_theme_mentions ?? 3),
    suppressed: root.suppressed !== false,
    completed_count:
      typeof root.completed_count === "number" ? root.completed_count : null,
    response_count:
      typeof root.response_count === "number" ? root.response_count : null,
    response_rate:
      typeof root.response_rate === "number" ? root.response_rate : null,
    outcomes: (root.outcomes as TutorFeedbackSummary["outcomes"]) ?? null,
    helped: array(root.helped),
    themes: array(root.themes),
    previous: (root.previous as TutorFeedbackSummary["previous"]) ?? null,
  };
}

export async function getFeedbackAnalytics(
  supabase: Client,
  days: number,
  tutorId?: string,
): Promise<FeedbackAnalytics> {
  const { data, error } = await supabase.rpc("get_feedback_analytics", {
    p_days: days,
    p_tutor_id: tutorId,
  });
  if (error) {
    console.error("get_feedback_analytics failed:", error.message);
    throw new Error("Could not load feedback analytics.");
  }
  const root = record(data);
  return {
    period_days: Number(root.period_days ?? days),
    tutor_id: (root.tutor_id as string | null) ?? null,
    time_zone: String(root.time_zone ?? "UTC"),
    minimum_responses: Number(root.minimum_responses ?? 5),
    eligible_count: Number(root.eligible_count ?? 0),
    response_count: Number(root.response_count ?? 0),
    response_rate:
      typeof root.response_rate === "number" ? root.response_rate : null,
    suppressed: root.suppressed !== false,
    solved_rate: typeof root.solved_rate === "number" ? root.solved_rate : null,
    outcomes: (root.outcomes as FeedbackAnalytics["outcomes"]) ?? null,
    helped: array(root.helped),
    partly_reasons: array(root.partly_reasons),
    barriers: array(root.barriers),
    trend: array(root.trend),
    follow_ups: {
      open: 0,
      contacted: 0,
      resolved: 0,
      closed: 0,
      oldest_active_at: null,
      ...record(root.follow_ups),
    } as FeedbackAnalytics["follow_ups"],
    resolutions: array(root.resolutions),
    by_tutor: array(root.by_tutor),
    generated_at: String(root.generated_at ?? new Date().toISOString()),
  };
}

export async function listFeedbackResponses(
  supabase: Client,
  input: {
    view: FeedbackView;
    limit: number;
    offset: number;
    days: number;
    tutorId?: string;
  },
): Promise<FeedbackResponseList> {
  const { data, error } = await supabase.rpc("list_feedback_responses", {
    p_view: input.view,
    p_limit: input.limit,
    p_offset: input.offset,
    p_days: input.days,
    p_tutor_id: input.tutorId,
  });
  if (error) {
    console.error("list_feedback_responses failed:", error.message);
    throw new Error("Could not load feedback responses.");
  }
  const root = record(data);
  return {
    view: (root.view as FeedbackView | undefined) ?? input.view,
    limit: Number(root.limit ?? input.limit),
    offset: Number(root.offset ?? input.offset),
    total: Number(root.total ?? 0),
    items: array<FeedbackResponseListItem>(root.items),
  };
}

export async function getFeedbackCase(
  supabase: Client,
  feedbackId: string,
): Promise<FeedbackCase | null> {
  const { data, error } = await supabase.rpc("get_feedback_case", {
    p_feedback_id: feedbackId,
  });
  if (error) {
    if (isMissing(error)) return null;
    console.error("get_feedback_case failed:", error.message);
    throw new Error("Could not load this feedback case.");
  }
  const root = record(data);
  return {
    feedback: root.feedback as FeedbackCase["feedback"],
    consultation: root.consultation as FeedbackCase["consultation"],
    tutor: root.tutor as FeedbackCase["tutor"],
    student: root.student as FeedbackCase["student"],
    follow_up: (root.follow_up as FeedbackCase["follow_up"] | null) ?? null,
    notes: array(root.notes),
  };
}
