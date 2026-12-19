"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { StatusBadge } from "@/components/consultations/status-badge";
import { Button } from "@/components/ui/button";
import {
  calendarDateForInstant,
  formatCalendarDay,
  formatCalendarTime,
  shiftCalendarPeriod,
  type CalendarRange,
  type CalendarView,
} from "@/lib/scheduling/calendar";
import type { AvailabilityRule } from "@/lib/scheduling/availability";
import type {
  ScheduleConsultation,
  ScheduleTimeOff,
} from "@/lib/operations/types";
import { cn } from "@/lib/utils";

function buildHref(
  basePath: string,
  params: {
    view: CalendarView;
    date: string;
    query?: Record<string, string | undefined>;
  },
) {
  const search = new URLSearchParams();
  search.set("view", params.view);
  search.set("date", params.date);
  for (const [key, value] of Object.entries(params.query ?? {})) {
    if (value) search.set(key, value);
  }
  return `${basePath}?${search.toString()}`;
}

function localDateKey(iso: string, timeZone: string): string {
  return calendarDateForInstant(iso, timeZone);
}

function lastLocalDateKey(iso: string, timeZone: string): string {
  const end = Date.parse(iso);
  if (Number.isNaN(end)) return calendarDateForInstant(iso, timeZone);
  return calendarDateForInstant(new Date(Math.max(0, end - 1)).toISOString(), timeZone);
}

function timeOffByDay(
  timeOff: ScheduleTimeOff[],
  days: string[],
  timeZone: string,
): Map<string, ScheduleTimeOff[]> {
  const map = new Map<string, ScheduleTimeOff[]>();
  for (const block of timeOff) {
    const startDay = localDateKey(block.starts_at, timeZone);
    const endDay = lastLocalDateKey(block.ends_at, timeZone);
    for (const day of days) {
      if (day >= startDay && day <= endDay) {
        const list = map.get(day) ?? [];
        list.push(block);
        map.set(day, list);
      }
    }
  }
  return map;
}

function EventButton({
  consultation,
  timeZone,
  showTutor,
  onSelect,
}: {
  consultation: ScheduleConsultation;
  timeZone: string;
  showTutor: boolean;
  onSelect: (consultation: ScheduleConsultation) => void;
}) {
  const start = formatCalendarTime(consultation.scheduled_at, timeZone);
  const end = formatCalendarTime(consultation.ends_at, timeZone);
  return (
    <button
      type="button"
      onClick={() => onSelect(consultation)}
      className={cn(
        "w-full rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
        consultation.status === "scheduled"
          ? "border-brand-blue/20 bg-brand-sky-soft/70 hover:bg-brand-sky-soft"
          : "border-brand-line/70 bg-brand-sand/40 hover:bg-brand-sand/70",
      )}
    >
      <span className="flex items-center justify-between gap-2 text-[0.7rem] font-bold text-brand-navy">
        <span>
          {start}–{end}
        </span>
        {consultation.has_open_handoff ? (
          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[0.6rem] font-extrabold text-amber-900">
            Cover
          </span>
        ) : null}
      </span>
      <span className="mt-1 block truncate text-sm font-bold text-brand-navy">
        {consultation.student_name}
      </span>
      {showTutor ? (
        <span className="block truncate text-xs font-semibold text-brand-muted">
          {consultation.tutor_name ?? "Unassigned"}
        </span>
      ) : null}
      <span className="mt-1 block">
        <StatusBadge status={consultation.status} />
      </span>
    </button>
  );
}

export function ScheduleCalendar({
  view,
  date,
  today,
  range,
  basePath,
  timeZone,
  consultations,
  timeOff,
  availability,
  query,
  onSelectConsultation,
}: {
  view: CalendarView;
  date: string;
  today: string;
  range: CalendarRange;
  basePath: string;
  timeZone: string;
  consultations: ScheduleConsultation[];
  timeOff: ScheduleTimeOff[];
  availability?: AvailabilityRule[];
  query?: Record<string, string | undefined>;
  onSelectConsultation: (consultation: ScheduleConsultation) => void;
}) {
  const dayKeys = useMemo(() => range.days.map((day) => day.date), [range.days]);
  const consultationsByDay = useMemo(() => {
    const map = new Map<string, ScheduleConsultation[]>();
    for (const consultation of consultations) {
      const key = localDateKey(consultation.scheduled_at, timeZone);
      const list = map.get(key) ?? [];
      list.push(consultation);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
    }
    return map;
  }, [consultations, timeZone]);
  const leaveByDay = useMemo(
    () => timeOffByDay(timeOff, dayKeys, timeZone),
    [timeOff, dayKeys, timeZone],
  );

  const initialSelectedDay = useMemo(() => {
    if (date >= range.startDate && date <= range.endDate) return date;
    const firstInMonth = range.days.find((day) => day.inCurrentMonth);
    return firstInMonth?.date ?? range.startDate;
  }, [date, range]);
  const [selectedDay, setSelectedDay] = useState(initialSelectedDay);
  const activeSelectedDay = dayKeys.includes(selectedDay)
    ? selectedDay
    : initialSelectedDay;

  const prevDate = shiftCalendarPeriod(date, view, -1);
  const nextDate = shiftCalendarPeriod(date, view, 1);

  const availabilityFor = (weekday: number) =>
    (availability ?? []).filter((rule) => rule.weekday === weekday);

  return (
    <section className="space-y-4" aria-label="Schedule calendar">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.6rem] border border-brand-line/80 bg-white px-4 py-3.5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon" className="border-brand-navy/15 bg-white">
            <Link
              href={buildHref(basePath, { view, date: prevDate, query })}
              aria-label="Previous period"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="border-brand-navy/15 bg-white">
            <Link href={buildHref(basePath, { view, date: today, query })}>Today</Link>
          </Button>
          <Button asChild variant="outline" size="icon" className="border-brand-navy/15 bg-white">
            <Link
              href={buildHref(basePath, { view, date: nextDate, query })}
              aria-label="Next period"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl">
          {range.title}
        </h2>

        <div className="flex items-center gap-1 rounded-full bg-brand-sand/70 p-1">
          {(["week", "month"] as const).map((option) => (
            <Link
              key={option}
              href={buildHref(basePath, { view: option, date, query })}
              aria-current={view === option ? "page" : undefined}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-bold capitalize transition-colors",
                view === option
                  ? "bg-brand-navy text-white"
                  : "text-brand-navy hover:bg-white/70",
              )}
            >
              {option}
            </Link>
          ))}
        </div>
      </div>

      <p className="text-xs font-semibold text-brand-muted">
        All times shown in {timeZone}.
      </p>

      {view === "week" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
          {range.days.map((day) => {
            const label = formatCalendarDay(day.date);
            const events = consultationsByDay.get(day.date) ?? [];
            const leaves = leaveByDay.get(day.date) ?? [];
            const windows = availabilityFor(day.weekday);
            const isToday = day.date === today;
            return (
              <div
                key={day.date}
                className={cn(
                  "flex min-h-44 flex-col gap-2 rounded-[1.35rem] border bg-white p-3",
                  isToday
                    ? "border-brand-blue/50 ring-2 ring-brand-blue/15"
                    : "border-brand-line/75",
                )}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-extrabold text-brand-navy">
                    {label.weekdayShort}{" "}
                    <span className="text-brand-muted">{label.dayMonth}</span>
                  </p>
                  {isToday ? (
                    <span className="rounded-full bg-brand-lime px-2 py-0.5 text-[0.62rem] font-extrabold text-brand-navy">
                      Today
                    </span>
                  ) : null}
                </div>

                {availability ? (
                  <p className="text-[0.68rem] leading-snug font-semibold text-brand-muted">
                    {windows.length > 0
                      ? windows
                          .map((rule) => `${rule.start_local}–${rule.end_local}`)
                          .join(", ")
                      : "Not available"}
                  </p>
                ) : null}

                {leaves.map((leave) => (
                  <span
                    key={`${leave.id}-${day.date}`}
                    className={cn(
                      "rounded-lg px-2 py-1 text-[0.66rem] leading-snug font-bold",
                      leave.status === "approved"
                        ? "bg-amber-100 text-amber-900"
                        : "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
                    )}
                  >
                    Leave ({leave.status}){leave.tutor_name ? ` · ${leave.tutor_name}` : ""}
                  </span>
                ))}

                {events.length > 0 ? (
                  <div className="space-y-2">
                    {events.map((consultation) => (
                      <EventButton
                        key={consultation.id}
                        consultation={consultation}
                        timeZone={timeZone}
                        showTutor={Boolean(consultation.tutor_name)}
                        onSelect={onSelectConsultation}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-auto text-xs text-brand-muted/80">No consultations</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-[1.6rem] border border-brand-line/80 bg-white p-2">
            <div className="min-w-[44rem]">
              <div className="grid grid-cols-7 px-1 pb-2 text-center text-[0.68rem] font-bold tracking-wide text-brand-muted uppercase">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
                  <div key={name} className="py-1">
                    {name}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {range.days.map((day) => {
                  const events = consultationsByDay.get(day.date) ?? [];
                  const leaves = leaveByDay.get(day.date) ?? [];
                  const isToday = day.date === today;
                  const isSelected = day.date === activeSelectedDay;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDay(day.date)}
                      aria-pressed={isSelected}
                      aria-label={`${formatCalendarDay(day.date).long}${
                        leaves.length > 0 ? ", on leave" : ""
                      }${
                        events.length > 0
                          ? `, ${events.length} ${events.length === 1 ? "session" : "sessions"}`
                          : ""
                      }`}
                      className={cn(
                        "flex min-h-24 flex-col items-start gap-1 rounded-xl border p-2 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
                        isSelected
                          ? "border-brand-blue bg-brand-sky-soft/60"
                          : "border-brand-line/70 hover:bg-brand-cream/70",
                        !day.inCurrentMonth && "opacity-55",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-6 items-center justify-center rounded-full text-xs font-extrabold",
                          isToday ? "bg-brand-navy text-brand-lime" : "text-brand-navy",
                        )}
                      >
                        {day.dayNumber}
                      </span>
                      {leaves.length > 0 ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[0.6rem] font-bold text-amber-900">
                          Leave
                        </span>
                      ) : null}
                      {events.length > 0 ? (
                        <span className="rounded-full bg-brand-sky-soft px-1.5 py-0.5 text-[0.6rem] font-extrabold text-brand-navy">
                          {events.length} {events.length === 1 ? "session" : "sessions"}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-4 sm:p-5">
            <h3 className="text-base font-extrabold text-brand-navy">
              {formatCalendarDay(activeSelectedDay).long}
            </h3>
            {(consultationsByDay.get(activeSelectedDay) ?? []).length === 0 &&
            (leaveByDay.get(activeSelectedDay) ?? []).length === 0 ? (
              <p className="mt-2 text-sm text-brand-muted">
                Nothing scheduled on this day.
              </p>
            ) : (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {(consultationsByDay.get(activeSelectedDay) ?? []).map((consultation) => (
                  <EventButton
                    key={consultation.id}
                    consultation={consultation}
                    timeZone={timeZone}
                    showTutor={Boolean(consultation.tutor_name)}
                    onSelect={onSelectConsultation}
                  />
                ))}
                {(leaveByDay.get(activeSelectedDay) ?? []).map((leave) => (
                  <div
                    key={leave.id}
                    className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200"
                  >
                    Leave ({leave.status}) · {leave.tutor_name ?? "Tutor"} ·{" "}
                    {formatCalendarTime(leave.starts_at, timeZone)}–
                    {formatCalendarTime(leave.ends_at, timeZone)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
