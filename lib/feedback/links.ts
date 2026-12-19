import type { FeedbackView } from "@/lib/feedback/taxonomy";

export const FEEDBACK_PAGE_SIZE = 20;

/** Builds the admin feedback URL while preserving the active filters. */
export function feedbackHref(input: {
  view?: FeedbackView;
  days: number;
  tutor?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (input.view) params.set("view", input.view);
  params.set("days", String(input.days));
  if (input.tutor) params.set("tutor", input.tutor);
  if (input.page && input.page > 1) params.set("page", String(input.page));
  return `/admin/feedback?${params.toString()}`;
}
