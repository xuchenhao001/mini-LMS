import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Clock } from "lucide-react";

import { TutorScheduleView } from "@/components/schedule/tutor-schedule-view";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getTutorSchedule } from "@/lib/operations/server";
import {
  buildCalendarRange,
  parseCalendarDate,
  type CalendarView,
} from "@/lib/scheduling/calendar";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";

export const metadata: Metadata = {
  title: "My schedule",
  description: "View your tutoring schedule for the week or month.",
};

type TutorSchedulePageProps = {
  searchParams: Promise<{
    view?: string | string[];
    date?: string | string[];
  }>;
};

export default async function TutorSchedulePage({
  searchParams,
}: TutorSchedulePageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.scheduleReadOwn);
  const params = await searchParams;
  const policy = await getSchedulingPolicy(supabase, "tutor/schedule");
  const today = todayInPolicy(policy);
  const view: CalendarView = params.view === "month" ? "month" : "week";
  const date =
    parseCalendarDate(Array.isArray(params.date) ? params.date[0] : params.date) ??
    today;
  const range = buildCalendarRange(view, date, policy.timeZone);
  const schedule = await getTutorSchedule(supabase, range.fromIso, range.toIso);

  return (
    <div data-workspace="wide" className="space-y-7">
      <header className="enter-rise flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            Tutor workspace
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            My schedule
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            See your assigned consultations, availability and leave for the
            week or month. Open a session to record its outcome, add a private
            note or request cover.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild variant="outline" className="h-11 border-brand-navy/15 bg-white">
            <Link href="/tutor/availability">
              <Clock className="size-4" aria-hidden="true" />
              Availability
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 border-brand-navy/15 bg-white">
            <Link href="/tutor/leave">
              <CalendarClock className="size-4" aria-hidden="true" />
              Leave & cover
            </Link>
          </Button>
        </div>
      </header>

      <TutorScheduleView
        view={view}
        date={date}
        today={today}
        range={range}
        basePath="/tutor/schedule"
        timeZone={policy.timeZone}
        consultations={schedule.consultations}
        timeOff={schedule.time_off}
        availability={schedule.availability}
      />
    </div>
  );
}
