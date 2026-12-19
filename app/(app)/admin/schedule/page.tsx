import type { Metadata } from "next";

import { TeamScheduleView } from "@/components/schedule/team-schedule-view";
import {
  hasPermission,
  PERMISSIONS,
} from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { TEAM_SCHEDULE_STATUS_FILTERS } from "@/lib/operations/labels";
import { getTeamSchedule } from "@/lib/operations/server";
import { uuidSchema } from "@/lib/operations/validation";
import {
  buildCalendarRange,
  parseCalendarDate,
  type CalendarView,
} from "@/lib/scheduling/calendar";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";
import { parseEnumParam } from "@/lib/workspace/list";

export const metadata: Metadata = {
  title: "Team schedule",
  description: "Tutor and consultation coverage across the organisation.",
};

type TeamSchedulePageProps = {
  searchParams: Promise<{
    view?: string | string[];
    date?: string | string[];
    tutor?: string | string[];
    status?: string | string[];
  }>;
};

export default async function TeamSchedulePage({
  searchParams,
}: TeamSchedulePageProps) {
  const { supabase, permissions } = await requirePermission(
    PERMISSIONS.teamScheduleRead,
  );
  const params = await searchParams;
  const policy = await getSchedulingPolicy(supabase, "admin/schedule");
  const today = todayInPolicy(policy);
  const view: CalendarView = params.view === "month" ? "month" : "week";
  const date =
    parseCalendarDate(Array.isArray(params.date) ? params.date[0] : params.date) ??
    today;
  const rawTutor = Array.isArray(params.tutor) ? params.tutor[0] : params.tutor;
  const tutorFilter = rawTutor && uuidSchema.safeParse(rawTutor).success
    ? rawTutor
    : undefined;
  const statusFilter = parseEnumParam(
    params.status,
    TEAM_SCHEDULE_STATUS_FILTERS,
    "all",
  );
  const range = buildCalendarRange(view, date, policy.timeZone);
  const schedule = await getTeamSchedule(
    supabase,
    range.fromIso,
    range.toIso,
    tutorFilter,
  );
  const canReassign = hasPermission(permissions, PERMISSIONS.assignmentManage);
  const canRecordOutcome = hasPermission(
    permissions,
    PERMISSIONS.consultationReadAll,
  );

  return (
    <div data-workspace="wide" className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Operations
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Team schedule
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          See consultations across tutors, unassigned bookings and approved or
          requested leave for the week or month. Open a session to assign or
          reassign cover.
        </p>
      </header>

      <TeamScheduleView
        view={view}
        date={date}
        today={today}
        range={range}
        basePath="/admin/schedule"
        timeZone={policy.timeZone}
        consultations={schedule.consultations}
        timeOff={schedule.time_off}
        tutors={schedule.tutors}
        tutorFilter={tutorFilter}
        statusFilter={statusFilter}
        canReassign={canReassign}
        canRecordOutcome={canRecordOutcome}
      />
    </div>
  );
}
