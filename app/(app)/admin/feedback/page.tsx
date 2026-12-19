import type { Metadata } from "next";
import Link from "next/link";
import { Download, ShieldCheck } from "lucide-react";

import { AnalyticsOverview } from "@/components/feedback/admin-feedback-analytics";
import { ResponsesBrowser } from "@/components/feedback/admin-feedback-responses";
import { Button } from "@/components/ui/button";
import { fieldControlClass } from "@/components/ui/form-field";
import { PERMISSIONS, hasPermission } from "@/lib/auth/permissions";
import { requireAnyPermission } from "@/lib/auth/session";
import { parsePageParam } from "@/lib/consultations/pagination";
import { FEEDBACK_PAGE_SIZE, feedbackHref } from "@/lib/feedback/links";
import {
  getFeedbackAnalytics,
  listFeedbackResponses,
} from "@/lib/feedback/server";
import {
  DEFAULT_FEEDBACK_DAYS,
  FEEDBACK_PERIOD_OPTIONS,
  parseFeedbackDays,
  parseFeedbackView,
} from "@/lib/feedback/taxonomy";
import { listTutors } from "@/lib/operations/server";
import { uuidSchema } from "@/lib/operations/validation";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Student feedback",
  description:
    "See whether consultations are solving students' problems and follow up where they ask for help.",
};


type AdminFeedbackPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminFeedbackPage({
  searchParams,
}: AdminFeedbackPageProps) {
  const { supabase, permissions } = await requireAnyPermission([
    PERMISSIONS.feedbackTriage,
    PERMISSIONS.feedbackAnalyticsRead,
  ]);
  const canTriage = hasPermission(permissions, PERMISSIONS.feedbackTriage);
  const canAnalytics = hasPermission(permissions, PERMISSIONS.feedbackAnalyticsRead);

  const raw = await searchParams;
  const days = parseFeedbackDays(raw.days);
  const view = parseFeedbackView(
    raw.view,
    canTriage ? "help_requested" : "all",
  );
  const tutorRaw = first(raw.tutor);
  const tutorId =
    tutorRaw && uuidSchema.safeParse(tutorRaw).success ? tutorRaw : undefined;
  const page = parsePageParam(raw.page);

  const [analytics, responses, tutors, policy] = await Promise.all([
    canAnalytics
      ? getFeedbackAnalytics(supabase, days, tutorId)
      : Promise.resolve(null),
    canTriage
      ? listFeedbackResponses(supabase, {
          view,
          limit: FEEDBACK_PAGE_SIZE,
          offset: (page - 1) * FEEDBACK_PAGE_SIZE,
          days,
          tutorId,
        })
      : Promise.resolve(null),
    listTutors(supabase),
    getSchedulingPolicy(supabase, "admin/feedback"),
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil((responses?.total ?? 0) / FEEDBACK_PAGE_SIZE),
  );
  const exportParams = new URLSearchParams({ days: String(days) });
  if (tutorId) exportParams.set("tutorId", tutorId);
  const exportHref = `/api/admin/feedback/export?${exportParams.toString()}`;

  return (
    <div className="space-y-8">
      <header className="enter-rise flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            Operations
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            Student feedback
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            See whether consultations are solving students’ problems, and follow
            up where they ask for help. Tutors only ever see grouped trends.
          </p>
        </div>
        {canAnalytics ? (
          <Button asChild variant="outline" className="h-11 shrink-0 border-brand-navy/15 bg-white">
            <a href={exportHref} download>
              <Download className="size-4" aria-hidden="true" />
              Export CSV
            </a>
          </Button>
        ) : null}
      </header>

      <form
        method="get"
        action="/admin/feedback"
        className="flex flex-wrap items-end gap-3 rounded-[1.5rem] border border-brand-line/80 bg-white/80 p-4"
      >
        <input type="hidden" name="view" value={view} />
        <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
          Period
          <select
            name="days"
            defaultValue={String(days)}
            className={cn(
              fieldControlClass,
              "h-11 w-full max-w-full appearance-auto py-0 text-sm sm:h-10 sm:w-auto",
            )}
          >
            {FEEDBACK_PERIOD_OPTIONS.map((option) => (
              <option key={option.days} value={option.days}>
                {option.label}
              </option>
            ))}
            {FEEDBACK_PERIOD_OPTIONS.some((option) => option.days === days) ? null : (
              <option value={days}>Last {days} days</option>
            )}
          </select>
        </label>
        <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
          Tutor
          <select
            name="tutor"
            defaultValue={tutorId ?? ""}
            className={cn(
              fieldControlClass,
              "h-11 w-full max-w-full appearance-auto py-0 text-sm sm:h-10 sm:w-auto",
            )}
          >
            <option value="">All tutors</option>
            {tutors.map((tutor) => (
              <option key={tutor.id} value={tutor.id}>
                {tutor.display_name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline" size="sm" className="h-10 border-brand-navy/15 bg-white">
          Apply
        </Button>
        {tutorId || days !== DEFAULT_FEEDBACK_DAYS ? (
          <Link
            href={feedbackHref({ view, days: DEFAULT_FEEDBACK_DAYS })}
            className="touch-target inline-flex items-center pb-2 text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink sm:pb-2"
          >
            Reset filters
          </Link>
        ) : null}
      </form>

      {analytics ? (
        <AnalyticsOverview
          analytics={analytics}
          days={days}
          tutorId={tutorId}
        />
      ) : null}

      {responses ? (
        <ResponsesBrowser
          responses={responses}
          view={view}
          days={days}
          tutorId={tutorId}
          page={page}
          totalPages={totalPages}
          timeZone={policy.timeZone}
        />
      ) : null}

      {!canTriage && canAnalytics ? (
        <p className="flex items-start gap-2.5 rounded-2xl bg-white/70 px-4 py-3 text-xs leading-relaxed text-brand-muted ring-1 ring-brand-line/70">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand-navy" aria-hidden="true" />
          Your role can view grouped analytics and exports, not individual
          responses or student identities.
        </p>
      ) : null}
    </div>
  );
}

